/**
 * permission feature — bash command decomposition.
 *
 * One `bash` tool call becomes an ordered list of {@link CommandUnit}s, each
 * carrying the command it runs, whether that command mutates, the working
 * directory in force at that point, and the paths it touches. The policy layer
 * answers per unit and the strictest unit wins.
 *
 * Precision is deliberately bounded (this is a boundary guard, not a sandbox):
 *  - `shell-quote` tokenizes with real quoting rules; operators split the
 *    stream into simple commands.
 *  - Command substitution, backticks, `bash -c`/`eval` payloads, and the common
 *    indirection wrappers (`sudo`, `env`, `xargs`, `find -exec`, …) are peeled
 *    or recursed into.
 *  - Heredoc bodies are stripped before parsing.
 *  - Anything the parser cannot account for is marked `opaque`; policy answers
 *    `ask` for an opaque unit regardless of mode (fail closed).
 */
import { homedir } from "node:os";
import { resolve } from "node:path";
import {
	type ControlOperator,
	type GlobPattern,
	type ParseEntry,
	parse as parseShell,
	quote as quoteWords,
} from "shell-quote";
import type { Effect } from "./constants.js";
import { expandHome } from "./paths.js";

/** One filesystem path a unit touches. */
export interface UnitTarget {
	/** Absolute lexical path (policy canonicalizes it). */
	readonly path: string;
	readonly effect: Effect;
	readonly source: "redirect" | "operand";
}

/** One simple command of a bash program. */
export interface CommandUnit {
	/** Reconstructed text, for prompts and denial reasons. */
	readonly raw: string;
	/** First word before wrapper peeling (`sudo` stays visible here). */
	readonly headWord: string;
	/** Command after wrapper peeling. */
	readonly command: string;
	/** Arguments after wrapper peeling, without redirects. */
	readonly args: readonly string[];
	readonly effect: Effect;
	readonly opaque: boolean;
	/** Working directory in force, or `null` when it cannot be resolved. */
	readonly base: string | null;
	readonly targets: readonly UnitTarget[];
	/** Human-facing reason when {@link opaque} is set. */
	readonly note?: string;
}

const SENTINEL = "\u0000";

/**
 * Shell keywords and grouping words: structure, not commands. Left in place
 * they parsed as unknown commands (`if`, `then`, `fi`, `{`, `}`), which is a
 * write with the base directory as target — an outside-project ask for a
 * read-only loop (audit 2026-11-20/2026-12-01: 2 asks). They are stripped at
 * segment edges only, so an operand that happens to be `{` or `!` in the
 * middle of a command is untouched.
 */
const STRUCTURAL_LEADING = new Set([
	"if", "then", "else", "elif", "fi", "while", "until", "!", "{", "}",
]);
const STRUCTURAL_TRAILING = new Set(["}", "]]"]);

/**
 * Device sinks: writing to them is a no-op, not a boundary decision. They are
 * excluded whenever they appear as a plain operand (`curl -o /dev/null`),
 * not just as a redirect target (`cmd > /dev/null`). Commands that mutate the
 * node itself (`rm /dev/null`, `mv /dev/null x`) still collect the target —
 * the write-path branch below keeps them visible to the policy.
 */
const DEVICE_SINKS = new Set(["/dev/null", "/dev/stdout", "/dev/stderr"]);

/**
 * Commands whose ordinary arguments are never filesystem paths. `echo` /
 * `printf` can only write through a redirect, which is collected separately,
 * so skipping their operands cannot hide a write and avoids treating a
 * message containing `/` plus an unresolved variable as an opaque path.
 */
const NO_PATH_OPERANDS = new Set(["echo", "printf"]);

/**
 * Flags whose value is data even when it looks like a path. `curl -w
 * '%{http_code}\n'` contains a backslash, so the path heuristic claimed a
 * write target inside the project (audit 2026-10-26: 2 asks). The table stays
 * small on purpose: every entry widens the read blind spot for that flag.
 */
const DATA_VALUE_OPTS: Record<string, ReadonlySet<string>> = {
	curl: new Set([
		"-w", "--write-out", "-H", "--header", "-d", "--data", "--data-raw",
		"--data-binary", "--data-urlencode", "-X", "--request", "-A",
		"--user-agent", "-e", "--referer", "-u", "--user", "-b", "--cookie",
		"-F", "--form", "--form-string", "-x", "--proxy",
	]),
};

/**
 * Flags that name a file the command writes. Their value is a target even when
 * it does not look like a path, and an unresolved value must fail closed:
 * `curl -o "$X"` used to be dropped on the floor and judged as a write to the
 * working directory, which is the wrong directory whenever `$X` points
 * elsewhere.
 */
const WRITE_VALUE_OPTS: Record<string, ReadonlySet<string>> = {
	curl: new Set([
		"-o", "--output", "--output-dir", "-D", "--dump-header", "-c",
		"--cookie-jar", "--stderr", "--trace", "--trace-ascii",
		"--etag-save", "--libcurl",
	]),
};

/**
 * Curl options whose value is a local file (or socket), not a URL operand.
 * They need an explicit pass because the URL rule below skips unresolved
 * operands: without it, `--cacert "$X/ca.pem"` or `--upload-file "$X/f"`
 * would lose the fail-closed behaviour they had before that rule. The target
 * keeps the command's existing effect, so `-T` does not silently change the
 * policy it had before this table was added.
 */
const CURL_LOCAL_FILE_OPTS = new Set([
	"-T", "--upload-file", "-K", "--config", "-E", "--cert",
	"--proxy-cert", "--key", "--proxy-key", "--cacert", "--proxy-cacert",
	"--capath", "--proxy-capath", "--crlfile", "--proxy-crlfile",
	"--pubkey", "--pinnedpubkey", "--proxy-pinnedpubkey", "--netrc-file",
	"--random-file", "--egd-file", "--unix-socket",
	"--abstract-unix-socket", "--etag-compare",
]);

/**
 * Commands whose operands are URLs, not filesystem paths. A curl operand is
 * fetched, never opened, so an unresolved one (`curl "$API$path"`,
 * `curl "${H[@]}" …`) is an unknown URL rather than a path the boundary could
 * judge (audit 2026-11-15 → 2026-11-25: 17 asks, all of them `allow`). The
 * file side of curl is declared in {@link WRITE_VALUE_OPTS} (`-o`, `-D`, `-c`)
 * and in {@link DATA_VALUE_OPTS}; `curl file:///…` reads are the same read
 * blind spot as a bare filename operand.
 */
const URL_OPERAND_COMMANDS = new Set(["curl"]);

/**
 * `-o` / `--output` is an output path for most commands, but a plain flag for
 * these: `find … -o -name x` and `grep -o PATTERN` were both treated as writes
 * to an "output file" named after the next word (audit 2026-11-20/2026-12-02;
 * the pattern-looking value even resolved through the glob fallback). The ssh
 * family uses `-o Key=value` for config options.
 */
const DASH_O_IS_FLAG = new Set([
	"find", "fd", "grep", "egrep", "fgrep", "rg", "ag", "ps", "mount",
	"umount", "ssh", "scp", "sftp", "rsync", "tar",
]);

/* -------------------------------------------------------------------------- */
/* Read/write classification                                                  */
/* -------------------------------------------------------------------------- */

/** Commands that only read, unless an option guard below withdraws the claim. */
const READ_COMMANDS = new Set([
	"ls", "cat", "tac", "head", "tail", "less", "more", "bat", "grep", "egrep",
	"fgrep", "rg", "ag", "wc", "uniq", "cut", "tr", "column", "file", "stat",
	"du", "df", "tree", "pwd", "echo", "printf", "date", "whoami", "id",
	"uname", "which", "type", "ps", "history", "diff", "cmp", "md5sum",
	"sha1sum", "sha256sum", "base64", "realpath", "dirname", "basename",
	"readlink", "test", "[", "true", "false", "sleep", "seq", "bc", "expr",
	"tput", "jq", "yq", "sort", "sed", "awk", "find", "fd", "nl", "rev",
	"comm", "paste", "join", "split", "fold", "fmt", "pr", "od", "xxd",
	"[[",
]);

/** Commands that mutate by name. */
const WRITE_COMMANDS = new Set([
	"rm", "rmdir", "mv", "cp", "mkdir", "touch", "chmod", "chown", "chgrp",
	"ln", "truncate", "shred", "dd", "tee", "install", "rsync", "scp", "sftp",
	"unlink", "mkfifo", "mknod", "setfacl", "chattr", "patch", "docker",
	"podman", "systemctl", "service", "kill", "killall", "pkill", "crontab",
	"useradd", "userdel", "groupadd", "passwd", "mount", "umount", "swapon",
	"swapoff", "iptables", "ufw", "git", "npm", "pnpm", "yarn", "bun",
	"pip", "pip3", "uv", "cargo", "go", "make", "cmake", "python", "python3",
	"node", "ruby", "perl", "php", "java", "tsx", "deno",
]);

/** Commands whose operands are always paths, even when they are bare names. */
const WRITE_PATH_COMMANDS = new Set([
	"rm", "rmdir", "mv", "cp", "mkdir", "touch", "chmod", "chown", "chgrp",
	"ln", "truncate", "shred", "unlink", "tee", "install", "rsync", "scp",
	"sftp", "mkfifo", "mknod", "setfacl", "chattr", "patch",
]);

/** Git verbs that only read. Anything else is treated as mutating. */
const GIT_READ_VERBS = new Set([
	"log", "diff", "show", "status", "blame", "grep", "rev-parse", "rev-list",
	"describe", "shortlog", "cat-file", "show-ref", "for-each-ref", "ls-files",
	"ls-tree", "merge-base", "cherry", "check-ignore", "check-attr",
	"count-objects", "whatchanged", "diff-tree", "name-rev", "stash",
	"reflog", "worktree", "tag", "config", "remote", "branch", "help",
]);

/** Package-manager verbs that only read. */
const PKG_READ_VERBS = new Set([
	"view", "info", "search", "list", "ls", "why", "outdated", "config",
	"licenses", "tree",
]);

/** Git options that take a value; the verb follows them. */
const GIT_VALUE_OPTS = new Set([
	"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path",
]);

/** Index of the first non-option word, skipping values of `valueOpts`. */
function firstNonOption(
	args: readonly string[],
	valueOpts: ReadonlySet<string>,
): number {
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg === "--") return i + 1;
		if (arg.startsWith("-") && arg !== "-") {
			if (valueOpts.has(arg)) i++;
			continue;
		}
		return i;
	}
	return -1;
}

function hasFlag(args: readonly string[], ...flags: string[]): boolean {
	return args.some((arg) => flags.includes(arg));
}

/**
 * Effective read/write classification for one peeled command.
 * Unknown commands are writes: mutation is the fail-closed assumption.
 */
export function commandEffect(command: string, args: readonly string[]): Effect {
	if (command === "git") {
		const verbIndex = firstNonOption(args, GIT_VALUE_OPTS);
		const verb = verbIndex >= 0 ? args[verbIndex] : "";
		const rest = verbIndex >= 0 ? args.slice(verbIndex + 1) : [];
		if (!GIT_READ_VERBS.has(verb)) return "write";
		if (verb === "stash") {
			return rest.length === 0 || rest[0] === "list" || rest[0] === "show"
				? "read"
				: "write";
		}
		if (verb === "tag") return hasFlag(rest, "-l", "--list") ? "read" : "write";
		if (verb === "branch") {
			const positional = rest.filter((a) => !a.startsWith("-"));
			return positional.length === 0 ? "read" : "write";
		}
		if (verb === "config") {
			return hasFlag(rest, "--get", "--get-all", "--get-regexp", "-l", "--list")
				? "read"
				: "write";
		}
		if (verb === "remote") {
			return hasFlag(rest, "-v", "--verbose", "show", "get-url") ? "read" : "write";
		}
		if (verb === "reflog") {
			return rest.length === 0 || rest[0] === "show" ? "read" : "write";
		}
		return "read";
	}
	if (["npm", "pnpm", "yarn", "bun"].includes(command)) {
		const verbIndex = firstNonOption(args, new Set(["--prefix", "-C", "--dir"]));
		const verb = verbIndex >= 0 ? args[verbIndex] : "";
		return PKG_READ_VERBS.has(verb) ? "read" : "write";
	}
	if (command === "sed") {
		const inPlace = args.some(
			(arg) => arg === "--in-place" || /^-[a-zA-Z]*i/.test(arg),
		);
		return inPlace ? "write" : "read";
	}
	if (command === "sort") {
		return hasFlag(args, "-o", "--output") ? "write" : "read";
	}
	if (command === "find") {
		return args.some(
			(arg) =>
				arg === "-delete" || arg === "-exec" || arg === "-execdir" ||
				arg === "-ok" || arg === "-okdir",
		)
			? "write"
			: "read";
	}
	if (command === "fd") {
		return args.some(
			(arg) => arg === "-x" || arg === "-X" || arg.startsWith("--exec"),
		)
			? "write"
			: "read";
	}
	if (command === "curl") {
		const writes = args.some(
			(arg) =>
				arg === "-O" || arg === "--remote-name" || arg === "-T" ||
				arg === "--upload-file" || arg === "--output" || arg === "-o" ||
				/^-[a-zA-Z]*[oO]$/.test(arg),
		);
		return writes ? "write" : "read";
	}
	if (command === "wget") {
		const toStdout = args.some(
			(arg) => arg === "-O-" || arg === "-qO-" || arg === "--output-document=-",
		);
		return toStdout ? "read" : "write";
	}
	if (command === "tar") {
		const verb = args.find((arg) => /^[a-zA-Z]+$/.test(arg)) ?? "";
		return /[xc]/.test(verb) ? "write" : "read";
	}
	if (command === "docker" || command === "podman") return containerEffect(args);
	if (READ_COMMANDS.has(command)) return "read";
	if (WRITE_COMMANDS.has(command)) return "write";
	return "write";
}

/* -------------------------------------------------------------------------- */
/* Token helpers                                                              */
/* -------------------------------------------------------------------------- */

const SEPARATORS = new Set([
	"&&", "||", ";", "&", "|", "|&", ";;", ";;&", ";&",
]);
const REDIRECTS = new Set([
	">", ">>", ">|", "&>", "&>>", "<", "<<<", ">&", "<&", "<>",
]);
const WRITE_REDIRECTS = new Set([">", ">>", ">|", "&>", "&>>", ">&", "<>"]);
const PROCESS_SUBSTITUTION = new Set(["<(", ">("]);

/**
 * Container subcommands that only inspect. `docker compose ps` in a directory
 * outside the session roots used to ask as an "outside-project write" (audit
 * 2026-10-29) although it touches no local file; anything not listed — `run`,
 * `exec`, `rm`, `build`, … — stays a write. `exec` in particular runs an
 * arbitrary command and must keep asking.
 */
const CONTAINER_READ_SUBCOMMANDS = new Set([
	"ps", "logs", "inspect", "images", "version", "info", "top", "stats",
	"port", "diff", "history", "search", "events", "df",
]);
const CONTAINER_VALUE_OPTS = new Set([
	"-H", "--host", "--context", "-c", "--config", "--log-level",
	"--tlscacert", "--tlscert", "--tlskey",
]);
const COMPOSE_READ_SUBCOMMANDS = new Set([
	"ps", "logs", "config", "top", "images", "version", "ls", "port",
]);
const COMPOSE_VALUE_OPTS = new Set([
	"-f", "--file", "-p", "--project-name", "--profile",
	"--project-directory", "--env-file", "--ansi", "--progress",
]);

function containerEffect(args: readonly string[]): Effect {
	const top = firstNonOption(args, CONTAINER_VALUE_OPTS);
	if (top < 0) return "write";
	if (args[top] === "compose") {
		const rest = args.slice(top + 1);
		const inner = firstNonOption(rest, COMPOSE_VALUE_OPTS);
		return inner >= 0 && COMPOSE_READ_SUBCOMMANDS.has(rest[inner])
			? "read"
			: "write";
	}
	return CONTAINER_READ_SUBCOMMANDS.has(args[top]) ? "read" : "write";
}

function opOf(entry: ParseEntry): string | undefined {
	if (typeof entry !== "object" || entry === null) return undefined;
	if (!("op" in entry)) return undefined;
	return (entry as { op: string }).op;
}

function isGlob(entry: ParseEntry): entry is GlobPattern {
	return opOf(entry) === "glob";
}

function isControl(entry: ParseEntry): entry is ControlOperator {
	const op = opOf(entry);
	return op !== undefined && op !== "glob";
}

function wordOf(entry: ParseEntry): string | undefined {
	if (typeof entry === "string") return entry;
	if (isGlob(entry)) return entry.pattern;
	return undefined;
}

function hasSentinel(value: string): boolean {
	return value.includes(SENTINEL);
}

/* -------------------------------------------------------------------------- */
/* Pre-passes                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Remove heredoc bodies so their text is never parsed as commands.
 * `undefined` means an unterminated heredoc: the caller marks the whole
 * command opaque.
 */
export function stripHeredocs(input: string): string | undefined {
	const lines = input.split("\n");
	const kept: string[] = [];
	let index = 0;
	while (index < lines.length) {
		const line = lines[index];
		const match = /<<-?\s*(['"]?)([A-Za-z0-9_]+)\1/.exec(line);
		if (!match) {
			kept.push(line);
			index++;
			continue;
		}
		const delimiter = match[2];
		kept.push(
			line.slice(0, match.index) + line.slice(match.index + match[0].length),
		);
		index++;
		let closed = false;
		while (index < lines.length) {
			const body = lines[index];
			index++;
			if (body.trim() === delimiter) {
				closed = true;
				break;
			}
		}
		if (!closed) return undefined;
	}
	return kept.join("\n");
}

/**
 * Replace `$(…)` and backtick substitutions with placeholder words and return
 * their payloads, so the outer command parses cleanly and each payload can be
 * analysed as a command of its own.
 *
 * Quote-aware: inside single quotes both forms are literal text, not commands
 * (`grep -n ':title="x`' file` is a pattern, not an unterminated
 * substitution — audit 2026-11-05). Inside double quotes they do expand, as in
 * bash.
 */
export function extractSubstitutions(input: string): {
	text: string;
	payloads: string[];
} | undefined {
	const payloads: string[] = [];
	let out = "";
	let index = 0;
	let quote: "'" | '"' | undefined;

	const takeSubstitution = (start: number, end: number): void => {
		payloads.push(input.slice(start, end));
		out += `${SENTINEL}SUBST${payloads.length - 1}${SENTINEL}`;
	};

	while (index < input.length) {
		const char = input[index];
		if (char === "\\" && quote !== "'") {
			out += input.slice(index, index + 2);
			index += 2;
			continue;
		}
		if (quote === "'") {
			out += char;
			if (char === "'") quote = undefined;
			index++;
			continue;
		}
		if (char === "'" && quote === undefined) {
			quote = "'";
			out += char;
			index++;
			continue;
		}
		if (char === '"' ) {
			quote = quote === '"' ? undefined : '"';
			out += char;
			index++;
			continue;
		}
		if (char === "`") {
			const end = input.indexOf("`", index + 1);
			if (end < 0) return undefined;
			takeSubstitution(index + 1, end);
			index = end + 1;
			continue;
		}
		if (char === "$" && input[index + 1] === "(") {
			const end = findClosingParen(input, index + 2);
			if (end < 0) return undefined;
			takeSubstitution(index + 2, end);
			index = end + 1;
			continue;
		}
		out += char;
		index++;
	}
	return { text: out, payloads };
}

/**
 * Remove shell comments, normalize line breaks, and verify quote balance in
 * one pass.
 *
 * `shell-quote` silently accepts an unterminated quote, so the balance check
 * is what keeps malformed input from being parsed as a command we then judge.
 * Comments are dropped first because an apostrophe in `# it's fine` would
 * otherwise look like an opening quote. `undefined` means unbalanced.
 *
 * Unquoted newlines become `;`: shell-quote treats a newline as plain
 * whitespace, so without this two commands on separate lines merged into one
 * segment (`ls⏎rm -rf x` looked like `ls rm -rf x` — a missed write, and the
 * common source of phantom "unresolved path" asks for multi-line scripts).
 * A backslash-newline is a line continuation in bash and is removed instead.
 */
function stripComments(input: string): string | undefined {
	let out = "";
	let quote: "'" | '"' | undefined;
	for (let i = 0; i < input.length; i++) {
		const char = input[i];
		if (quote !== "'") {
			if (char === "\\") {
				if (input[i + 1] === "\n") {
					i++;
					continue;
				}
				if (input[i + 1] === "\r" && input[i + 2] === "\n") {
					i += 2;
					continue;
				}
				out += input.slice(i, i + 2);
				i++;
				continue;
			}
		}
		if (quote) {
			out += char;
			if (char === quote) quote = undefined;
			continue;
		}
		if (char === "'" || char === '"') {
			quote = char;
			out += char;
			continue;
		}
		if (char === "#" && (i === 0 || /\s/.test(input[i - 1]))) {
			while (i < input.length && input[i] !== "\n") i++;
			out += ";";
			continue;
		}
		if (char === "\r" && input[i + 1] === "\n") {
			out += ";";
			i++;
			continue;
		}
		out += char === "\n" ? ";" : char;
	}
	return quote === undefined ? out : undefined;
}

/** Index of the `)` matching an already-consumed `(`, quote-aware. */
function findClosingParen(input: string, start: number): number {
	let depth = 1;
	let quote: "'" | '"' | undefined;
	for (let i = start; i < input.length; i++) {
		const char = input[i];
		if (char === "\\") {
			i++;
			continue;
		}
		if (quote) {
			if (char === quote) quote = undefined;
			continue;
		}
		if (char === "'" || char === '"') {
			quote = char;
			continue;
		}
		if (char === "(") depth++;
		if (char === ")") {
			depth--;
			if (depth === 0) return i;
		}
	}
	return -1;
}

/**
 * Environment proxy: unknown variables expand to a detectable sentinel
 * instead of the empty string, so `$DIR/secret` cannot silently become
 * `/secret` and slip past the boundary check.
 */
function envFor(base: string | null): Record<string, string> {
	const known: Record<string, string> = { HOME: homedir() };
	if (base) known.PWD = base;
	return new Proxy(known, {
		get(target, key) {
			if (typeof key !== "string") return undefined;
			if (Object.hasOwn(target, key)) return target[key];
			// A lone `$` — end of a double-quoted string (`"</div>\s*$"`), or
			// `$` before a character that cannot start a name — is literal in
			// bash. shell-quote still calls the proxy with an empty key for that
			// case; expanding it to the sentinel turned every such grep pattern
			// into an "unresolved path" (audit 2026-11-12: 5 asks).
			if (key === "") return "$";
			return `${SENTINEL}VAR${key}${SENTINEL}`;
		},
	});
}

/* -------------------------------------------------------------------------- */
/* Wrapper peeling                                                            */
/* -------------------------------------------------------------------------- */

const WRAPPER_VALUE_OPTS: Record<string, ReadonlySet<string>> = {
	sudo: new Set(["-u", "-g", "-p", "-C", "-h", "-U", "-T", "-r", "-R", "-D", "-t"]),
	doas: new Set(["-u", "-C"]),
	env: new Set(["-u", "-S", "-C", "--unset", "--split-string", "--chdir"]),
	xargs: new Set([
		"-I", "-n", "-P", "-L", "-s", "-d", "-E", "-a", "--replace", "--max-args",
		"--max-procs", "--max-lines", "--max-chars", "--delimiter", "--eof", "--arg-file",
	]),
	timeout: new Set(["-s", "-k", "--signal", "--kill-after"]),
	stdbuf: new Set(["-i", "-o", "-e"]),
	watch: new Set(["-n", "--interval"]),
	flock: new Set(["-w", "-E", "--timeout", "--conflict-exit-code"]),
	nice: new Set(["-n", "--adjustment"]),
	time: new Set(["-f", "--format", "-o", "--output"]),
	exec: new Set(["-a"]),
	parallel: new Set(["-j", "--jobs", "-n", "--max-args", "-I", "--replace"]),
	command: new Set(),
	builtin: new Set(),
	nohup: new Set(),
	setsid: new Set(),
};

const SHELLS = new Set(["bash", "sh", "dash", "zsh", "ksh"]);

/** Index of the first word after the wrapper's own options. */
function afterOptions(
	words: string[],
	start: number,
	values: ReadonlySet<string>,
): number {
	let index = start;
	while (index < words.length) {
		const word = words[index];
		if (word === "--") return index + 1;
		if (word.startsWith("-") && word !== "-") {
			index += values.has(word) ? 2 : 1;
			continue;
		}
		return index;
	}
	return index;
}

/** Peel one wrapper, returning the index of the inner command. */
function peelOne(words: string[]): { wrapper: string; inner: number } | undefined {
	const head = words[0];
	if (!head || !Object.hasOwn(WRAPPER_VALUE_OPTS, head)) return undefined;
	const values = WRAPPER_VALUE_OPTS[head];
	let index = afterOptions(words, 1, values);
	if (head === "timeout" || head === "flock") {
		// First non-option word: the duration (timeout) or the lock file (flock).
		if (index < words.length) index++;
	} else if (head === "env") {
		while (index < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[index])) {
			index++;
		}
	}
	return { wrapper: head, inner: index };
}

/* -------------------------------------------------------------------------- */
/* Segment analysis                                                           */
/* -------------------------------------------------------------------------- */

function opaqueUnit(
	raw: string,
	headWord: string,
	command: string,
	base: string | null,
	note: string,
): CommandUnit {
	return {
		raw,
		headWord,
		command,
		args: [],
		effect: "write",
		opaque: true,
		base,
		targets: [],
		note,
	};
}

/** First word that is not a leading `VAR=value` assignment. */
function firstCommandWord(words: readonly string[]): string {
	for (const word of words) {
		if (!/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) return word;
	}
	return "";
}

/** Whether a word looks like a filesystem path. */
export function looksLikePath(word: string): boolean {
	if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(word)) return false; // URL
	if (/^[A-Za-z]:[\\/]/.test(word) || word.startsWith("\\\\")) return true; // Windows drive / UNC
	return (
		word === "." ||
		word === ".." ||
		word.startsWith("/") ||
		word.startsWith("~") ||
		word.includes("/") ||
		// A bare backslash is *not* a path separator on POSIX: `\s*`, `\|`, and
		// `%{http_code}\n` are regex/format text, and treating them as paths made
		// read targets out of grep patterns (audit 2026-11-12). Relative Windows
		// spellings (`dir\file`) join the read blind spot; the target host here is
		// POSIX, and absolute Windows paths still match above.
		word.includes("*") ||
		word.includes("?") ||
		word.includes("[")
	);
}

/** Resolve one path word against a base; `undefined` when not resolvable. */
function resolveTargetPath(
	base: string | null,
	word: string,
): string | undefined {
	if (hasSentinel(word)) return undefined;
	const expanded = expandHome(word);
	if (/[*?[\]]/.test(expanded)) {
		// A glob names a set of children, so the decision target is the literal
		// prefix it expands from, not the directory that contains that prefix:
		// `rm -f /tmp/snap*.txt` used to resolve to `/tmp` and hit the
		// "recursive delete of a temp root" table. A pattern with no literal part
		// (`*.log`) still resolves to the directory itself, which is the
		// conservative answer for a bare-name glob.
		const prefix = expanded.slice(0, expanded.search(/[*?[\]]/));
		const literal = prefix.includes("/") ? prefix : ".";
		if (!literal.startsWith("/") && !literal.startsWith("~") && base === null) {
			return undefined;
		}
		return resolve(base ?? "/", expandHome(literal));
	}
	if (expanded.startsWith("/")) return resolve(expanded);
	if (base === null) return undefined;
	return resolve(base, expanded);
}

/** Positional words, skipping options and the values of known value options. */
export function operands(
	args: readonly string[],
	valueOpts: ReadonlySet<string>,
): string[] {
	const out: string[] = [];
	let afterDoubleDash = false;
	for (let i = 0; i < args.length; i++) {
		const word = args[i];
		if (afterDoubleDash) {
			out.push(word);
			continue;
		}
		if (word === "--") {
			afterDoubleDash = true;
			continue;
		}
		if (word.startsWith("-") && word !== "-") {
			if (valueOpts.has(word)) i++;
			continue;
		}
		out.push(word);
	}
	return out;
}

const WRITE_OPERAND_VALUE_OPTS = new Set([
	"-t", "-S", "-e", "-C", "-o", "--output", "--target-directory", "--suffix",
	"--reference", "--mode",
]);

/**
 * Extra flags whose next word is a value, per command. Without these, `scp -P
 * 2158 src host:dst` collected `2158` as a local write target (audit
 * 2026-11-20). Only flags that really take a value belong here: listing a
 * boolean flag would swallow the following operand and hide a real target.
 */
const WRITE_COMMAND_VALUE_OPTS: Record<string, ReadonlySet<string>> = {
	scp: new Set(["-P", "-i", "-F", "-o", "-c", "-l", "-S", "-J"]),
	sftp: new Set(["-P", "-b", "-F", "-i", "-o", "-S", "-D", "-R", "-l"]),
	rsync: new Set([
		"-e", "--rsh", "--port", "--timeout", "--bwlimit", "--exclude",
		"--include", "--filter", "--files-from", "--exclude-from",
		"--include-from", "--log-file", "--partial-dir", "--temp-dir",
		"--link-dest", "--compare-dest", "--copy-dest",
	]),
};

/**
 * Copies normally read their sources: only the last operand (or the `-t`
 * directory) is written. `mv` is excluded because it removes the source;
 * `rsync --remove-source-files` and `install -d` receive the same exception.
 */
const SOURCE_IS_READ = new Set(["cp", "ln", "install", "rsync", "scp"]);

/** Commands where `-t DIR` names the destination directory. */
const TARGET_DIRECTORY_COMMANDS = new Set(["cp", "ln", "install", "mv"]);
const TARGET_DIRECTORY_OPTS = new Set(["-t", "--target-directory"]);

/** Commands whose operands may name a path on another machine. */
const REMOTE_COMMANDS = new Set(["scp", "sftp", "rsync", "ssh"]);

/**
 * `host:path` (and `user@host:path`) is a path on the *remote* machine. Judging
 * it as a local path made every `scp … host:/tmp/x` a write to a directory that
 * does not exist; nothing on this filesystem is touched by that operand. Only
 * the ssh family uses this form, so the check stays scoped to those commands.
 */
function isRemotePath(word: string): boolean {
	if (/^[A-Za-z]:[\\/]/.test(word)) return false; // Windows drive
	if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(word)) return false; // URL
	return /^[^/\s:]+:/.test(word) || /^\[[^\]]+\]:/.test(word);
}

/**
 * grep-family commands whose **first positional operand is the pattern**, not a
 * path. `grep -n '</div>\s*$' src/a.vue` used to collect the pattern as a file
 * target (and an unresolved `$`/`\` in a pattern as an opaque path — audit
 * 2026-11-12: 5 asks). With `-e`/`-f` the pattern is named explicitly, so every
 * positional is a file again.
 */
const GREP_FAMILY = new Set(["grep", "egrep", "fgrep", "rg", "ag"]);
const GREP_VALUE_OPTS = new Set([
	"-A", "-B", "-C", "-m", "-d", "-e", "--regexp", "-f", "--file",
	"--after-context", "--before-context", "--context", "--max-count",
	"--directories", "--include", "--exclude", "--exclude-dir", "--exclude-from",
	"--label", "--color", "--colour",
]);

function dedupeTargets(targets: UnitTarget[]): UnitTarget[] {
	const seen = new Set<string>();
	const out: UnitTarget[] = [];
	for (const target of targets) {
		const key = `${target.effect}:${target.path}`;
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(target);
	}
	return out;
}

/** Separate redirects from the command words, keeping redirect targets typed. */
function splitRedirects(tokens: string[]): {
	words: string[];
	redirects: Array<{ op: string; target?: string }>;
	processSubstitution: boolean;
} {
	const words: string[] = [];
	const redirects: Array<{ op: string; target?: string }> = [];
	let processSubstitution = false;
	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i];
		if (PROCESS_SUBSTITUTION.has(token)) {
			processSubstitution = true;
			continue;
		}
		if (!REDIRECTS.has(token)) {
			words.push(token);
			continue;
		}
		// Keep a file descriptor (`2>`) out of the argument list.
		if (words.length > 0 && /^\d+$/.test(words[words.length - 1])) {
			words.pop();
		}
		const target = tokens[i + 1];
		if (target !== undefined && !REDIRECTS.has(target)) i++;
		redirects.push({ op: token, target });
	}
	return { words, redirects, processSubstitution };
}

/** The value of a declared option, including `--opt=value` and `-ovalue`. */
function declaredOptionValue(
	args: readonly string[],
	index: number,
	options: ReadonlySet<string>,
): { value: string | undefined; next: number; option: string } | undefined {
	const arg = args[index];
	if (options.has(arg)) {
		return { value: args[index + 1], next: index + 1, option: arg };
	}
	for (const option of options) {
		if (option.startsWith("--") && arg.startsWith(`${option}=`)) {
			return { value: arg.slice(option.length + 1), next: index, option };
		}
		if (option.length === 2 && arg.startsWith(option) && arg.length > 2) {
			return { value: arg.slice(2), next: index, option };
		}
	}
	return undefined;
}

/**
 * Targets of a path-writing command (`cp`, `rm`, `mkdir`, `scp`, …), or the
 * fail-closed note when one of its operands cannot be resolved.
 */
function writePathTargets(
	command: string,
	args: readonly string[],
	base: string | null,
): UnitTarget[] | string {
	const extra = WRITE_COMMAND_VALUE_OPTS[command];
	const valueOpts = extra
		? new Set([...WRITE_OPERAND_VALUE_OPTS, ...extra])
		: WRITE_OPERAND_VALUE_OPTS;
	const remote = REMOTE_COMMANDS.has(command);
	const ops = operands(args, valueOpts);
	// `cp -t DIR src…` / `ln -t DIR target`: the destination is named by the
	// flag and every operand is a source.
	let targetDirectory: ReturnType<typeof declaredOptionValue>;
	if (TARGET_DIRECTORY_COMMANDS.has(command)) {
		for (let i = 0; i < args.length; i++) {
			targetDirectory = declaredOptionValue(args, i, TARGET_DIRECTORY_OPTS);
			if (targetDirectory) break;
		}
	}
	const targets: UnitTarget[] = [];
	if (targetDirectory?.value !== undefined) {
		const pathValue = resolveTargetPath(base, targetDirectory.value);
		if (pathValue === undefined) return "unresolved path operand";
		targets.push({ path: pathValue, effect: "write", source: "operand" });
	}
	// A copy reads its sources and writes one destination; `mv` also removes
	// the source, so it stays a write everywhere.
	const removesSources = command === "rsync" && hasFlag(args, "--remove-source-files");
	const allAreTargets = command === "install" && hasFlag(args, "-d", "--directory");
	for (let i = 0; i < ops.length; i++) {
		const operand = ops[i];
		if (remote && isRemotePath(operand)) continue;
		const pathValue = resolveTargetPath(base, operand);
		if (pathValue === undefined) return "unresolved path operand";
		const source =
			SOURCE_IS_READ.has(command) &&
			!removesSources &&
			!allAreTargets &&
			(targetDirectory !== undefined || i < ops.length - 1);
		targets.push({
			path: pathValue,
			effect: source ? "read" : "write",
			source: "operand",
		});
	}
	return targets;
}

/**
 * Turn one simple command (already split on separators) into units.
 * Recursion depth is bounded so a pathological substitution cannot loop.
 */
function analyzeSegment(
	tokens: string[],
	base: string | null,
	depth: number,
): { units: CommandUnit[]; nextBase: string | null } {
	const raw = tokens.join(" ");
	const { words, redirects, processSubstitution } = splitRedirects(tokens);
	const headWord = firstCommandWord(words);

	if (processSubstitution) {
		return {
			units: [opaqueUnit(raw, headWord, "", base, "process substitution")],
			nextBase: base,
		};
	}
	if (words.length === 0) return { units: [], nextBase: base };

	// Leading `VAR=value` assignments belong to the segment's environment, not
	// to the command. A segment made only of assignments touches nothing, so it
	// produces no unit (audit 2026-11-12: `f=…jsonl` asked as a write).
	let peeled = words.filter(() => true);
	while (peeled.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=/.test(peeled[0])) {
		peeled = peeled.slice(1);
	}
	if (peeled.length === 0) return { units: [], nextBase: base };

	// Wrapper peeling: `sudo rm` is decided by `rm`, while `headWord` keeps the
	// wrapper visible for the danger table.
	for (let round = 0; round < 4; round++) {
		const step = peelOne(peeled);
		if (!step) break;
		// A plain `env` / `env FOO=1` prints the environment: nothing to resolve,
		// nothing to guard. Without this it was an opaque "wrapper runs no
		// visible command" (audit 2026-11-12: 5 asks for `env | grep …`).
		const rest = peeled.slice(step.inner);
		if (step.wrapper === "env" && rest.every((word) => ASSIGNMENT_RE.test(word))) {
			return {
				units: [{
					raw,
					headWord,
					command: "env",
					args: rest,
					effect: "read",
					opaque: false,
					base,
					targets: [],
				}],
				nextBase: base,
			};
		}
		if (step.inner >= peeled.length) {
			return {
				units: [opaqueUnit(raw, headWord, step.wrapper, base, "wrapper runs no visible command")],
				nextBase: base,
			};
		}
		peeled = peeled.slice(step.inner);
	}

	const command = peeled[0] ?? "";
	const args = peeled.slice(1);

	// Shell payloads and `eval`: recurse into the payload text.
	if (SHELLS.has(command) || command === "eval") {
		let payload: string | undefined;
		if (command === "eval") {
			payload = args.join(" ");
		} else {
			const flag = args.indexOf("-c");
			if (flag >= 0) payload = args[flag + 1];
		}
		if (payload !== undefined) {
			if (payload === "" || hasSentinel(payload) || depth >= 4) {
				return {
					units: [opaqueUnit(raw, headWord, command, base, "shell payload is not a literal")],
					nextBase: base,
				};
			}
			return { units: parseSubText(payload, base, depth + 1), nextBase: base };
		}
	}

	// `cd` changes the base for the commands that follow it.
	if (command === "cd") {
		const target = operands(args, new Set())[0];
		if (target === undefined) {
			const home = homedir();
			return {
				units: [{
					raw,
					headWord,
					command,
					args,
					effect: "read",
					opaque: false,
					base,
					targets: [{ path: home, effect: "read", source: "operand" }],
				}],
				nextBase: home,
			};
		}
		if (target === "-" || hasSentinel(target) || /^~[^/]/.test(target)) {
			return {
				units: [opaqueUnit(raw, headWord, command, base, "unresolved cd target")],
				nextBase: null,
			};
		}
		const destination = resolveTargetPath(base, target);
		if (destination === undefined) {
			return {
				units: [opaqueUnit(raw, headWord, command, base, "unresolved cd target")],
				nextBase: null,
			};
		}
		return {
			units: [{
				raw,
				headWord,
				command,
				args,
				effect: "read",
				opaque: false,
				base,
				targets: [{ path: destination, effect: "read", source: "operand" }],
			}],
			nextBase: destination,
		};
	}

	const effect = commandEffect(command, args);
	const targets: UnitTarget[] = [];
	const units: CommandUnit[] = [];

	// `find`/`fd` exec flags run a nested command.
	if (command === "find" || command === "fd") {
		const flagIndex = args.findIndex(
			(arg) =>
				arg === "-exec" || arg === "-execdir" || arg === "-ok" || arg === "-okdir" ||
				arg === "-x" || arg === "-X" || arg === "--exec" || arg === "--exec-batch",
		);
		if (flagIndex >= 0 && depth < 4) {
			const end = args.indexOf(";", flagIndex);
			const inner = args.slice(flagIndex + 1, end < 0 ? undefined : end);
			if (inner.length > 0) {
				units.push(...parseSubText(quoteWords(inner), base, depth + 1));
			}
		}
	}

	// Redirect targets are proof, independent of the command. `/dev/null` (and
	// the standard streams) are not files a boundary decision can meaningfully
	// guard; `cmd 2>/dev/null` is noise, not a write.
	for (const redirect of redirects) {
		if (redirect.target === undefined) continue;
		if (redirect.op === "<<<") continue; // herestring: data, not a path
		if (DEVICE_SINKS.has(redirect.target)) continue;
		const descriptor =
			(redirect.op === ">&" || redirect.op === "<&" || redirect.op === "&>") &&
			/^\d+$/.test(redirect.target);
		if (descriptor) continue;
		const pathValue = resolveTargetPath(base, redirect.target);
		if (pathValue === undefined) {
			return {
				units: [opaqueUnit(raw, headWord, command, base, "unresolved redirect target")],
				nextBase: base,
			};
		}
		targets.push({
			path: pathValue,
			effect: WRITE_REDIRECTS.has(redirect.op) ? "write" : "read",
			source: "redirect",
		});
	}

	// `git -C <dir>` makes every relative path argument (and the repo itself)
	// resolve against <dir> for this invocation; treat it like a local cd.
	let commandBase = base;
	if (command === "git") {
		for (let i = 0; i < args.length; i++) {
			const value = args[i] === "-C" ? args[i + 1] : undefined;
			if (value === undefined) continue;
			const destination = resolveTargetPath(commandBase, value);
			if (destination === undefined) {
				return {
					units: [opaqueUnit(raw, headWord, command, base, "unresolved git -C target")],
					nextBase: base,
				};
			}
			commandBase = destination;
		}
	}

	// Command-specific target extraction.
	if (WRITE_PATH_COMMANDS.has(command)) {
		const result = writePathTargets(command, args, commandBase);
		if (typeof result === "string") {
			return {
				units: [opaqueUnit(raw, headWord, command, base, result)],
				nextBase: base,
			};
		}
		targets.push(...result);
	} else if (
		command === "sed" &&
		effect === "write"
	) {
		// `sed -i` writes its file operands; the first non-option operand is the
		// script unless -e/-f already named one.
		const ops = operands(args, new Set(["-e", "--expression", "-f", "--file"]));
		const files = hasFlag(args, "-e", "--expression", "-f", "--file")
			? ops
			: ops.slice(1);
		for (const file of files) {
			const pathValue = resolveTargetPath(base, file);
			if (pathValue === undefined) {
				return {
					units: [opaqueUnit(raw, headWord, command, base, "unresolved sed target")],
					nextBase: base,
				};
			}
			targets.push({ path: pathValue, effect: "write", source: "operand" });
		}
	} else if (command === "dd") {
		for (const arg of args) {
			if (arg.startsWith("of=")) {
				const value = arg.slice(3);
				if (DEVICE_SINKS.has(value)) continue;
				const pathValue = resolveTargetPath(base, value);
				if (pathValue === undefined) {
					return {
						units: [opaqueUnit(raw, headWord, command, base, "unresolved dd target")],
						nextBase: base,
					};
				}
				targets.push({ path: pathValue, effect: "write", source: "operand" });
			} else if (arg.startsWith("if=")) {
				const pathValue = resolveTargetPath(base, arg.slice(3));
				if (pathValue) {
					targets.push({ path: pathValue, effect: "read", source: "operand" });
				}
			}
		}
	}

	// Declared file-writing flags (`curl -o`, `curl -D`, …): the value is a
	// target even when it does not look like a path, and an unresolved one is
	// opaque rather than silently dropped.
	const writeOpts = WRITE_VALUE_OPTS[command];
	if (writeOpts) {
		for (let i = 0; i < args.length; i++) {
			const matched = declaredOptionValue(args, i, writeOpts);
			if (!matched) continue;
			const { value, next, option } = matched;
			if (value === undefined) {
				i = next;
				continue;
			}
			// `-` is stdout for curl's file outputs, but `--output-dir -` names
			// a directory literally called `-`.
			if (DEVICE_SINKS.has(value) || (value === "-" && option !== "--output-dir")) {
				i = next;
				continue;
			}
			const pathValue = resolveTargetPath(commandBase, value);
			if (pathValue === undefined) {
				return {
					units: [opaqueUnit(raw, headWord, command, base, "unresolved output target")],
					nextBase: base,
				};
			}
			targets.push({ path: pathValue, effect: "write", source: "operand" });
			i = next;
		}
	}

	// Path-like arguments are targets for every command, except for commands
	// whose arguments are data (`echo`, `printf`), declared data flags, and
	// device sinks. Path-writing commands collected their operands above; the
	// blanket pass would re-add a copy's source as a write.
	if (!NO_PATH_OPERANDS.has(command) && !WRITE_PATH_COMMANDS.has(command)) {
		const dataOpts = DATA_VALUE_OPTS[command];
		const patternIndex =
			GREP_FAMILY.has(command) &&
			!hasFlag(args, "-e", "--regexp", "-f", "--file")
				? firstNonOption(args, GREP_VALUE_OPTS)
				: -1;
		for (let i = 0; i < args.length; i++) {
			const arg = args[i];
			const declaredWrite = writeOpts
				? declaredOptionValue(args, i, writeOpts)
				: undefined;
			if (declaredWrite) {
				// The write pass above owns both the option and its value.
				i = declaredWrite.next;
				continue;
			}
			const localFile =
				command === "curl"
					? declaredOptionValue(args, i, CURL_LOCAL_FILE_OPTS)
					: undefined;
			if (localFile) {
				const value = localFile.value;
				if (value !== undefined && value !== "-") {
					const pathValue = resolveTargetPath(commandBase, value);
					if (pathValue === undefined) {
						return {
							units: [opaqueUnit(raw, headWord, command, base, "unresolved path argument")],
							nextBase: base,
						};
					}
					targets.push({ path: pathValue, effect, source: "operand" });
				}
				i = localFile.next;
				continue;
			}
			if (dataOpts?.has(arg)) {
				i++;
				continue;
			}
			if (i === patternIndex) continue;
			if (DEVICE_SINKS.has(arg)) continue;
			// A curl operand is a URL: an unresolved one is an unknown address,
			// not a path this layer could judge (see URL_OPERAND_COMMANDS).
			// Option-shaped words are never operands: an unhandled inline option
			// must keep failing closed rather than ride on the URL exemption.
			if (
				hasSentinel(arg) &&
				URL_OPERAND_COMMANDS.has(command) &&
				!arg.startsWith("-")
			) continue;
			if (REMOTE_COMMANDS.has(command) && isRemotePath(arg)) continue;
			if (!looksLikePath(arg)) continue;
			// `sed -i` operands were already classified above; its script is not a path.
			if (command === "sed" && effect === "write") continue;
			const pathValue = resolveTargetPath(commandBase, arg);
			if (pathValue === undefined) {
				return {
					units: [opaqueUnit(raw, headWord, command, base, "unresolved path argument")],
					nextBase: base,
				};
			}
			targets.push({ path: pathValue, effect, source: "operand" });
		}
	}

	// `-o FILE` / `--output FILE` writes whatever the command is. `echo` and
	// `printf` do not have an output option, so their `-o` is data too; the
	// commands in DASH_O_IS_FLAG use `-o` as a plain flag and are skipped.
	if (!NO_PATH_OPERANDS.has(command) && !DASH_O_IS_FLAG.has(command)) {
		for (let i = 0; i < args.length; i++) {
			if (args[i] !== "-o" && args[i] !== "--output") continue;
			const value = args[i + 1];
			if (value === undefined || DEVICE_SINKS.has(value)) continue;
			if (hasSentinel(value)) {
				return {
					units: [opaqueUnit(raw, headWord, command, base, "unresolved output target")],
					nextBase: base,
				};
			}
			// A non-path value is an option argument (`ssh -o BatchMode=yes`); the
			// ssh family is exempt above, so a bare filename still counts here
			// (`sort -o out.txt f`).
			const pathValue = resolveTargetPath(commandBase, value);
			if (pathValue === undefined) {
				return {
					units: [opaqueUnit(raw, headWord, command, base, "unresolved output target")],
					nextBase: base,
				};
			}
			targets.push({ path: pathValue, effect: "write", source: "operand" });
		}
	}

	units.push({
		raw,
		headWord,
		command,
		args,
		effect: targets.some((t) => t.effect === "write") ? "write" : effect,
		opaque: false,
		base: commandBase ?? base,
		targets: dedupeTargets(targets),
	});
	return { units, nextBase: base };
}

/* -------------------------------------------------------------------------- */
/* Program parsing                                                            */
/* -------------------------------------------------------------------------- */

/**
 * One simple command plus the separators that bound it. The separators are kept
 * because they decide whether a statement is unconditional: an assignment
 * behind `&&`/`||` may never run, and one in a pipeline runs in a subshell.
 */
interface Segment {
	readonly words: string[];
	readonly previous: string | undefined;
	readonly next: string | undefined;
}

function segmentTokens(entries: ParseEntry[]): Segment[] {
	const segments: Segment[] = [];
	let current: string[] = [];
	let previous: string | undefined;
	const flush = (next: string | undefined): void => {
		if (current.length > 0) segments.push({ words: current, previous, next });
		current = [];
		previous = next;
	};
	for (const entry of entries) {
		if (isControl(entry)) {
			if (SEPARATORS.has(entry.op)) {
				flush(entry.op);
				continue;
			}
			if (entry.op === "(" || entry.op === ")") continue;
			current.push(entry.op);
			continue;
		}
		const word = wordOf(entry);
		if (word !== undefined) current.push(word);
	}
	flush(undefined);
	return segments;
}

const PLACEHOLDER = /\u0000SUBST(\d+)\u0000/g;

/* -------------------------------------------------------------------------- */
/* Literal for-loops                                                          */
/* -------------------------------------------------------------------------- */

/**
 * `for f in a b; do grep x "$f"; done` is a common read-only inspection
 * shape. The tokenizer leaves `$f` as an unresolved sentinel, which made every
 * such command opaque (audit 2026-11-12: 29 of 61 asks). Expanding the literal
 * loop values is what bash does, so the per-unit judgement sees real paths.
 *
 * This deliberately does **not** persist ordinary `NAME=value` assignments from
 * a command that might not run them in order: without a control-flow graph,
 * `false && d=/safe; rm "$d/x"` or `d=/safe; read d; rm "$d/x"` would be
 * judged against the wrong path. Assignments are substituted only inside a
 * plain sequential command (see {@link canPersistAssignments}), and even then
 * only the ones that are provably literal and unconditional. Loop expansion
 * likewise stops for a variable reassigned or passed to a shell builtin that
 * can mutate it.
 *
 * Anything not provably literal — a value from `$(…)`, a loop over an unknown
 * list, more than {@link MAX_EXPANSIONS} combinations, a value with whitespace
 * — is left untouched: the sentinel survives and the unit stays opaque.
 */
const MAX_EXPANSIONS = 64;
const ASSIGNMENT_RE = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;
const SUBST_PLACEHOLDER_RE = /\u0000SUBST\d+\u0000/;

/**
 * Words that make assignment substitution unsound. Each one can run a command
 * conditionally, more than once, in a subshell, or reassign a name behind the
 * parser's back; a command containing any of them keeps the old fail-closed
 * behavior (no cross-segment substitution at all).
 */
const ASSIGNMENT_HOSTILE = new Set([
	"if", "then", "else", "elif", "fi", "case", "esac", "while", "until",
	"for", "do", "done", "select", "function", "source", ".", "eval",
	"exec", "read", "readarray", "mapfile", "unset", "export", "declare",
	"local", "typeset", "let", "return", "exit", "trap", "set", "shift",
	"builtin", "command", "printf", "getopts", "coproc", "fc",
]);

interface LoopFrame {
	readonly name: string;
	/** Literal values; empty means "cannot expand, keep failing closed". */
	readonly values: readonly string[];
}

interface ExpansionState {
	/** Open `for` loops, innermost last. */
	readonly loops: LoopFrame[];
	/** Literal `NAME=value` assignments in force, text order. */
	readonly assignments: Map<string, string>;
	/** `false` disables cross-segment assignment substitution. */
	readonly persist: boolean;
}

function variableMarker(name: string): string {
	return `${SENTINEL}VAR${name}${SENTINEL}`;
}

/** A value that can be substituted without changing word splitting. */
function isLiteralValue(value: string): boolean {
	return (
		value !== "" &&
		!hasSentinel(value) &&
		!SUBST_PLACEHOLDER_RE.test(value) &&
		!/\s/.test(value)
	);
}

/** `for NAME in w1 w2 …`; any other header keeps an unexpandable frame. */
function parseForHeader(words: readonly string[]): LoopFrame {
	const name = words[1] ?? "";
	if (words[2] !== "in") return { name, values: [] };
	const values = words.slice(3);
	return { name, values: values.every(isLiteralValue) ? values : [] };
}

/** Stop expanding a loop variable after code may have changed its value. */
function disableLoopVariable(state: ExpansionState, name: string): void {
	for (let i = 0; i < state.loops.length; i++) {
		if (state.loops[i].name === name) {
			state.loops[i] = { name, values: [] };
		}
	}
}

const LOOP_MUTATING_COMMANDS = new Set([
	"read", "readarray", "mapfile", "unset", "export", "declare", "local",
	"typeset", "let", "printf",
]);
const LOOP_DYNAMIC_COMMANDS = new Set(["eval", "source", "."]);

/** Conservative guard for builtins that can assign to a named variable. */
function disableMutatedLoopVariables(
	words: readonly string[],
	state: ExpansionState,
): void {
	const command = words[0];
	if (LOOP_DYNAMIC_COMMANDS.has(command)) {
		for (const loop of state.loops) disableLoopVariable(state, loop.name);
		return;
	}
	if (!LOOP_MUTATING_COMMANDS.has(command)) return;
	for (const arg of words.slice(1)) {
		const match = /^([A-Za-z_][A-Za-z0-9_]*)(?:=|$)/.exec(arg);
		if (match) disableLoopVariable(state, match[1]);
	}
}

/** Remove shell keywords and grouping words at the edges of a segment. */
function stripStructure(words: readonly string[]): string[] {
	let start = 0;
	let end = words.length;
	while (start < end && STRUCTURAL_LEADING.has(words[start])) start++;
	while (end > start && STRUCTURAL_TRAILING.has(words[end - 1])) end--;
	return words.slice(start, end);
}

/**
 * Whether a statement always runs exactly where the text says it does. An
 * assignment behind `&&` / `||` may be skipped, and one inside a pipeline runs
 * in a subshell, so neither may be remembered for later commands.
 */
function isUnconditional(segment: Segment): boolean {
	const before = segment.previous;
	const after = segment.next;
	return (
		(before === undefined || before === ";") &&
		(after === undefined || after === ";")
	);
}

/**
 * Whether cross-segment assignment substitution is sound for this command.
 *
 * Conditional constructs, loops, subshells, function definitions and the
 * builtins that can reassign a name behind the parser's back all make the text
 * order differ from the execution order, and a wrong substitution answers for
 * a path the command does not actually touch. Those commands keep every
 * `$VAR` fail-closed; a plain `PI=/opt/x; grep … $PI` is the case worth
 * resolving, because it is how a long install path is spelled in practice
 * (audit 2026-11-25 → 2026-12-02: 6 asks, all `allow`).
 */
function canPersistAssignments(
	entries: readonly ParseEntry[],
	payloads: readonly string[],
): boolean {
	// `$((NAME=value))` is an arithmetic expansion, but it reaches this walker
	// as a substitution payload just like `$(command)`. Any such payload may
	// reassign a shell variable, so keep later `$NAME` references fail-closed.
	if (payloads.some((payload) => payload.trimStart().startsWith("("))) {
		return false;
	}
	for (const entry of entries) {
		const op = opOf(entry);
		if (op === "(" || op === ")" || op === "&") return false;
		const word = wordOf(entry);
		if (word !== undefined && ASSIGNMENT_HOSTILE.has(word)) return false;
	}
	return true;
}

/**
 * Record (or, for a non-literal value, forget) the assignments of a
 * standalone `NAME=value` statement. Only called for statements that are known
 * to run unconditionally; anything else leaves the variable unresolved.
 */
function rememberAssignments(
	words: readonly string[],
	state: ExpansionState,
	unconditional: boolean,
): void {
	if (!state.persist) return;
	for (const word of words) {
		const match = ASSIGNMENT_RE.exec(word);
		if (!match) continue;
		if (unconditional && isLiteralValue(match[2])) {
			state.assignments.set(match[1], match[2]);
		} else {
			state.assignments.delete(match[1]);
		}
	}
}

/**
 * Apply loop keywords and literal expansion to one segment.
 *
 * Returns zero segments for structural statements (`for …`, `done`, a bare
 * assignment) and one segment per literal loop value otherwise.
 */
function expandSegment(
	words: readonly string[],
	state: ExpansionState,
	unconditional = false,
): string[][] {
	let rest = [...words];
	if (rest[0] === "do") rest = rest.slice(1);

	if (rest[0] === "done") {
		state.loops.pop();
		return [];
	}
	if (rest[0] === "for") {
		state.loops.push(parseForHeader(rest));
		return [];
	}
	rest = stripStructure(rest);
	if (rest.length === 0) return [];

	// A reassignment shadows the loop value from this point on. Do not substitute
	// the old literal into later commands; leave their variable marker opaque.
	while (rest.length > 0) {
		const match = ASSIGNMENT_RE.exec(rest[0]);
		if (!match) break;
		disableLoopVariable(state, match[1]);
		rest = rest.slice(1);
	}
	if (rest.length === 0) {
		rememberAssignments(words, state, unconditional);
		return [];
	}
	disableMutatedLoopVariables(rest, state);

	let variants: string[][] = [rest];
	// Innermost first: `for f in /a; do for f in /b; …` uses the inner binding.
	for (const loop of [...state.loops].reverse()) {
		if (loop.values.length === 0) continue;
		const marker = variableMarker(loop.name);
		const next: string[][] = [];
		for (const variant of variants) {
			for (const value of loop.values) {
				next.push(variant.map((word) => word.split(marker).join(value)));
				if (next.length > MAX_EXPANSIONS) return [rest];
			}
		}
		variants = next;
	}
	if (state.assignments.size > 0) {
		variants = variants.map((variant) =>
			variant.map((word) => {
				let out = word;
				for (const [name, value] of state.assignments) {
					out = out.split(variableMarker(name)).join(value);
				}
				return out;
			}),
		);
	}
	return variants;
}

/**
 * Token-level walker: substitutions are analysed where their placeholder
 * appears, so a payload after `cd /tmp` is judged against `/tmp`.
 */
function parseText(
	text: string,
	base: string | null,
	depth: number,
	payloads: readonly string[],
): CommandUnit[] {
	let entries: ParseEntry[];
	try {
		entries = parseShell(text, envFor(base));
	} catch {
		return [opaqueUnit(text, "", "", base, "the parser could not tokenize this command")];
	}
	const units: CommandUnit[] = [];
	let currentBase = base;
	const expansion: ExpansionState = {
		loops: [],
		assignments: new Map(),
		persist: canPersistAssignments(entries, payloads),
	};
	for (const segment of segmentTokens(entries)) {
		const cleaned: string[] = [];
		for (const word of segment.words) {
			let rest = word;
			for (const match of word.matchAll(PLACEHOLDER)) {
				const payload = payloads[Number(match[1])];
				if (payload !== undefined && depth < 4) {
					units.push(...parseSubText(payload, currentBase, depth + 1));
				}
				rest = rest.replace(match[0], "");
			}
			if (rest !== "") cleaned.push(rest);
		}
		if (cleaned.length === 0) continue;
		const unconditional = isUnconditional(segment);
		for (const words of expandSegment(cleaned, expansion, unconditional)) {
			const analyzed = analyzeSegment(words, currentBase, depth);
			units.push(...analyzed.units);
			currentBase = analyzed.nextBase;
		}
	}
	return units;
}

/** Extract substitutions from one command string, then walk it. */
function parseSubText(
	text: string,
	base: string | null,
	depth: number,
): CommandUnit[] {
	const withoutComments = stripComments(text);
	if (withoutComments === undefined) {
		return [opaqueUnit(text, "", "", base, "unbalanced quoting")];
	}
	const extracted = extractSubstitutions(withoutComments);
	if (extracted === undefined) {
		return [opaqueUnit(text, "", "", base, "unterminated command substitution")];
	}
	return parseText(extracted.text, base, depth, extracted.payloads);
}

/**
 * Parse one bash tool call into ordered command units.
 *
 * The initial base is the session working directory; `cd` folds forward
 * between segments. An empty command yields no units (nothing to gate); a
 * pre-pass failure yields one opaque unit.
 */
export function parseCommandUnits(command: string, cwd: string): CommandUnit[] {
	const stripped = stripHeredocs(command);
	if (stripped === undefined) {
		return [opaqueUnit(command, "", "", cwd, "unterminated heredoc")];
	}
	if (stripped.trim() === "") return [];
	return parseSubText(stripped, cwd, 0);
}
