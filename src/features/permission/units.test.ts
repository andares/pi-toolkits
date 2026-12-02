/**
 * Bash decomposition: segments, wrappers, substitution, cd folding, redirects,
 * read/write classification, and the fail-closed cases.
 */
import { homedir } from "node:os";
import { describe, expect, it } from "vitest";
import { parseCommandUnits, stripHeredocs, type CommandUnit } from "./units.js";

const CWD = "/proj";
const HOME = homedir();

function summary(command: string) {
	return parseCommandUnits(command, CWD).map((unit) => ({
		command: unit.command,
		head: unit.headWord,
		effect: unit.effect,
		opaque: unit.opaque,
		base: unit.base,
		targets: unit.targets.map((target) => `${target.effect}:${target.path}`),
	}));
}

function first(command: string): CommandUnit {
	return parseCommandUnits(command, CWD)[0];
}

describe("segments and cd folding", () => {
	it("splits on && and folds cd into the following command", () => {
		const units = summary("cd /tmp && rm x");
		expect(units).toHaveLength(2);
		expect(units[0]).toMatchObject({ command: "cd", base: CWD, targets: ["read:/tmp"] });
		expect(units[1]).toMatchObject({ command: "rm", base: "/tmp", targets: ["write:/tmp/x"] });
	});

	it("splits pipelines and keeps quoted operators as data", () => {
		expect(summary("cat a | grep x")).toHaveLength(2);
		expect(summary('echo "a && b"')).toHaveLength(1);
	});

	it("strips leading VAR=value assignments", () => {
		expect(first("FOO=bar rm x").command).toBe("rm");
		expect(first("FOO=bar rm x").headWord).toBe("rm");
	});

	it("returns no units for an empty command", () => {
		expect(parseCommandUnits("   ", CWD)).toEqual([]);
	});
});

describe("wrappers and nested execution", () => {
	it("peels sudo and keeps the wrapper visible", () => {
		const unit = first("sudo -u root rm -rf /");
		expect(unit).toMatchObject({ command: "rm", headWord: "sudo" });
		expect(unit.targets).toEqual([{ path: "/", effect: "write", source: "operand" }]);
	});

	it("peels xargs and env", () => {
		expect(first("xargs -I{} rm {}").command).toBe("rm");
		expect(first("env FOO=bar rm x").command).toBe("rm");
	});

	it("recurses into bash -c payloads", () => {
		const unit = first("bash -c 'rm -rf /tmp/x'");
		expect(unit).toMatchObject({ command: "rm", opaque: false });
		expect(unit.targets[0]?.path).toBe("/tmp/x");
	});

	it("finds a substitution inside a quoted word", () => {
		const units = summary('echo "x$(rm y)"');
		expect(units[0]).toMatchObject({ command: "rm", targets: ["write:/proj/y"] });
		expect(units[1]?.command).toBe("echo");
	});

	it("recurses into command substitution", () => {
		const units = summary("echo $(rm -rf /tmp/x)");
		expect(units[0]).toMatchObject({
			command: "rm",
			effect: "write",
			targets: ["write:/tmp/x"],
		});
		expect(units[1]).toMatchObject({ command: "echo", effect: "read" });
	});

	it("recurses into find -exec", () => {
		const units = summary("find . -name x -exec rm {} \\;");
		expect(units.map((unit) => unit.command)).toContain("rm");
	});
});

describe("redirects and heredocs", () => {
it("classifies redirect targets and ignores /dev/null", () => {
expect(summary("ls 2>/dev/null")[0]?.targets).toEqual([]);
expect(summary("echo hi > /tmp/x")[0]?.targets).toEqual(["write:/tmp/x"]);
expect(summary("cat < input > output")[0]?.targets).toEqual([
"read:/proj/input",
"write:/proj/output",
]);
});

it("ignores a device sink as a plain operand, not just a redirect", () => {
expect(summary("curl -s -o /dev/null https://example.com")[0]?.targets).toEqual([]);
expect(summary("sort -o /dev/null input")[0]?.targets).toEqual([]);
// A command that mutates the node itself still surfaces the target.
expect(summary("rm /dev/null")[0]?.targets).toEqual(["write:/dev/null"]);
});

	it("treats a redirect to a credential path as a write to it", () => {
		expect(summary("echo a > ~/.ssh/authorized_keys")[0]?.targets).toEqual([
			`write:${HOME}/.ssh/authorized_keys`,
		]);
	});

	it("keeps the redirect target as the target, not the command name", () => {
		expect(summary("ls > out.txt")[0]?.targets).toEqual(["write:/proj/out.txt"]);
		expect(summary("ls >> out.txt")[0]?.targets).toEqual(["write:/proj/out.txt"]);
		expect(summary("ls 2> err.txt")[0]?.targets).toEqual(["write:/proj/err.txt"]);
	});

	it("strips heredoc bodies and keeps the redirect", () => {
		const unit = first("cat > f <<EOF\nhello\nEOF");
		expect(unit).toMatchObject({ command: "cat", effect: "write" });
		expect(unit.targets).toEqual([{ path: "/proj/f", effect: "write", source: "redirect" }]);
	});

	it("marks an unterminated heredoc opaque", () => {
		expect(stripHeredocs("cat <<EOF\nunterminated")).toBeUndefined();
		expect(first("cat <<EOF\nunterminated").opaque).toBe(true);
	});
});

describe("read/write classification", () => {
	it("knows read and write commands", () => {
		expect(first("git log").effect).toBe("read");
		expect(first("git push").effect).toBe("write");
		expect(first("pnpm view react").effect).toBe("read");
		expect(first("pnpm install").effect).toBe("write");
		expect(first("cat notes.txt").effect).toBe("read");
	});

	it("withdraws a read claim for write-capable options", () => {
		const sed = first("sed -i s/a/b/ f.txt");
		expect(sed.effect).toBe("write");
		expect(sed.targets).toEqual([
			{ path: "/proj/f.txt", effect: "write", source: "operand" },
		]);
		expect(first("sort -o out.txt f").targets).toEqual([
			{ path: "/proj/out.txt", effect: "write", source: "operand" },
		]);
	});

	it("treats unknown commands as writes", () => {
		expect(first("frobnicate x").effect).toBe("write");
	});
});

describe("paths", () => {
	it("treats rm/mv/cp operands as targets even when bare", () => {
		expect(summary("rm notes.txt")[0]?.targets).toEqual(["write:/proj/notes.txt"]);
		// A copy reads its source and writes its destination; `mv` removes both.
		expect(summary("cp a b")[0]?.targets).toEqual(["read:/proj/a", "write:/proj/b"]);
		expect(summary("mv a b")[0]?.targets).toEqual(["write:/proj/a", "write:/proj/b"]);
	});

	it("resolves git -C against the -C directory, not the base", () => {
		expect(summary("git -C ../other log")[0]?.targets).toEqual([
			"read:/other",
		]);
		expect(summary("git -C /tmp log")[0]?.targets).toEqual(["read:/tmp"]);
		expect(summary("git -C \"$DIR\" log")[0]?.opaque).toBe(true);
	});

	it("collapses a glob to the directory it expands in", () => {
		expect(summary("rm -rf *")[0]?.targets).toEqual([`write:${CWD}`]);
	});

	it("does not treat URLs as paths", () => {
		expect(summary("curl -o /tmp/x https://example.com/a")[0]?.targets).toEqual([
			"write:/tmp/x",
		]);
	});

	it("does not treat echo/printf arguments as paths", () => {
		const echo = first('echo "  $f  改动 $tot 行 / 忽略空白后 $w 行"');
		expect(echo.opaque).toBe(false);
		expect(echo.targets).toEqual([]);
		const printf = first('printf "%s\\n" "$value"');
		expect(printf.opaque).toBe(false);
		expect(printf.targets).toEqual([]);
	});

	it("expands ~ while parsing", () => {
		expect(summary("tee ~/x")[0]?.targets).toEqual([`write:${HOME}/x`]);
	});
});

describe("fail closed", () => {
	it("marks an unresolved variable in a path position opaque", () => {
		expect(summary("cat $UNKNOWN/x")).toEqual([
			expect.objectContaining({ opaque: true, targets: [] }),
		]);
	});

	it("marks a non-literal cd and its following relative command opaque", () => {
		const units = summary('cd "$DIR" && rm x');
		expect(units[0]?.opaque).toBe(true);
		expect(units[1]?.opaque).toBe(true);
		expect(units[1]?.base).toBeNull();
	});

	it("ignores comments, including apostrophes inside them", () => {
		expect(first("echo hi # it's fine").opaque).toBe(false);
		expect(first("echo hi # a 'quote").opaque).toBe(false);
		expect(first("echo hi # x '").targets).toEqual([]);
	});

	it("marks unbalanced quoting opaque", () => {
		expect(first('echo "unclosed').opaque).toBe(true);
	});

	it("marks a non-literal shell payload opaque", () => {
		expect(first('bash -c "$CMD"').opaque).toBe(true);
	});
});

/**
 * Regressions from the 2026-10-26 → 2026-11-12 approval log (491 records,
 * 61 asks; replaying the commands against the parser showed 52 would still
 * ask). Each case below is one of the false-positive classes that log exposed.
 */
describe("approval-log regressions", () => {
	it("keeps a trailing `$` inside a quoted pattern literal", () => {
		const unit = first('grep -n "</div>\\s*$" src/a.vue');
		expect(unit).toMatchObject({ command: "grep", effect: "read", opaque: false });
		expect(unit.targets.map((target) => target.path)).toEqual(["/proj/src/a.vue"]);
	});

	it("keeps `$` before `|` and `)` inside a quoted pattern literal", () => {
		for (const command of [
			'grep -E "\\.php$"',
			'grep -cE "<STable($|[^A-Za-z])" f',
			'grep -n "label:\\|action\\|$" f',
		]) {
			expect(first(command).opaque).toBe(false);
		}
	});

	it("treats a backtick inside single quotes as pattern text", () => {
		// Shell: the backtick is literal inside '…'; the old scanner saw an
		// unterminated command substitution and failed the whole command closed.
		const unit = first("grep -rn ':title=\"x`' src/views");
		expect(unit.opaque).toBe(false);
		expect(unit.note).toBeUndefined();
	});

	it("splits commands separated by a newline (missing writes were possible)", () => {
		const units = summary("ls\nrm -rf /tmp/x");
		expect(units.map((unit) => unit.command)).toEqual(["ls", "rm"]);
		expect(units[1]?.targets).toEqual(["write:/tmp/x"]);
	});

	it("joins a backslash-newline as a line continuation", () => {
		const units = summary("echo a \\\nb");
		expect(units).toHaveLength(1);
		expect(units[0]?.command).toBe("echo");
	});

	it("gives a bare assignment no unit", () => {
		expect(parseCommandUnits("f=2026-10-29.jsonl", CWD)).toEqual([]);
	});

	it("resolves a literal assignment for the commands that follow it", () => {
		const units = summary('PI=/opt/pi; grep -n x "$PI/docs/a.md"');
		expect(units).toHaveLength(1);
		expect(units[0]).toMatchObject({ command: "grep", effect: "read", opaque: false });
		expect(units[0]?.targets).toEqual(["read:/opt/pi/docs/a.md"]);
	});

	it("keeps a conditional assignment unresolved", () => {
		// `&&` may skip the assignment, and the substitution would then answer for
		// a path the command never touches.
		for (const command of [
			'false && d=/safe; rm -rf "$d/x"',
			'if [ -d x ]; then d=/safe; fi; rm -rf "$d/x"',
			'd=/safe; d=$(mktemp); rm -rf "$d/x"',
			'f() { d=/safe; }; d=/etc; f; rm -rf "$d/x"',
		]) {
			const rm = summary(command).filter((unit) => unit.command === "rm");
			expect(rm[0]?.opaque).toBe(true);
		}
	});

	it("keeps a non-literal assignment unresolved", () => {
		const units = summary('f=$(date); sed -n 1p "d/$f"');
		expect(units.find((unit) => unit.command === "sed")?.opaque).toBe(true);
	});

	it("expands a literal for-loop over real paths", () => {
		const units = summary('for f in a b; do grep -n x "src/$f.vue"; done');
		expect(units.map((unit) => unit.command)).toEqual(["grep", "grep"]);
		expect(units.map((unit) => unit.targets)).toEqual([
			["read:/proj/src/a.vue"],
			["read:/proj/src/b.vue"],
		]);
	});

	it("expands a literal loop for cd-like flags (`git -C`)", () => {
		const units = summary('for d in /a /b; do git -C "$d" status; done');
		expect(units).toHaveLength(2);
		expect(units[0]).toMatchObject({ command: "git", base: "/a", opaque: false });
		expect(units[1]).toMatchObject({ command: "git", base: "/b", opaque: false });
	});

	it("leaves a loop over a substitution unexpanded (fail closed)", () => {
		const units = summary('for f in $(ls); do sed -n 1p "d/$f"; done');
		const sed = units.find((unit) => unit.command === "sed");
		expect(sed?.opaque).toBe(true);
	});

	it("treats a plain `env` as a read, not an opaque wrapper", () => {
		const units = summary('env | grep -i "^PI_"');
		expect(units.map((unit) => [unit.command, unit.effect, unit.opaque])).toEqual([
			["env", "read", false],
			["grep", "read", false],
		]);
	});

	it("does not treat curl data flags as path operands", () => {
		const unit = first("curl -s -o /dev/null -w '%{http_code}\\n' http://localhost:5173/");
		expect(unit.opaque).toBe(false);
		expect(unit.targets).toEqual([]);
	});

	it("keeps an unresolved input redirect fail-closed", () => {
		const unit = first('wc -l < "$f"');
		expect(unit).toMatchObject({ command: "wc", effect: "write", opaque: true });
		expect(unit.note).toBe("unresolved redirect target");
	});

	it("still fails closed on an unresolved output redirect", () => {
		expect(first('echo x > "$f"').opaque).toBe(true);
	});

	it("classifies container inspection subcommands as reads", () => {
		expect(first("docker compose ps --format '{{.Name}}'").effect).toBe("read");
		expect(first("docker ps -a").effect).toBe("read");
		expect(first("docker compose exec worker php -l x").effect).toBe("write");
		expect(first("docker run --rm alpine sh").effect).toBe("write");
	});

	it("does not let a previous assignment shadow a literal loop variable", () => {
		const units = summary('f=/proj; for f in /etc; do rm "$f/x"; done');
		expect(units).toHaveLength(1);
		expect(units[0]?.targets).toEqual(["write:/etc/x"]);
	});

	it("uses the inner binding for nested loops with the same variable", () => {
		const units = summary('for f in /proj; do for f in /etc; do rm "$f/x"; done; done');
		expect(units).toHaveLength(1);
		expect(units[0]?.targets).toEqual(["write:/etc/x"]);
	});

	it("stops loop expansion after the variable is reassigned", () => {
		const unit = first('for f in /proj; do f=/etc; rm "$f/x"; done');
		expect(unit).toMatchObject({ command: "rm", opaque: true });
	});

	it("stops loop expansion after a builtin can mutate the variable", () => {
		const unit = summary('for f in /proj; do read f; rm "$f/x"; done')
			.find((entry) => entry.command === "rm");
		expect(unit).toMatchObject({ command: "rm", opaque: true });
	});

	it("does not treat a conditional assignment as having executed", () => {
		const unit = summary('false && d=/proj; rm "$d/x"')
			.find((entry) => entry.command === "rm");
		expect(unit).toMatchObject({ command: "rm", opaque: true });
	});

	it("does not reuse a literal assignment after `read` changes it", () => {
		const unit = summary('d=/proj; read d; rm "$d/x"')
			.find((entry) => entry.command === "rm");
		expect(unit).toMatchObject({ command: "rm", opaque: true });
	});

	it("does not reuse an assignment after printf or arithmetic can change it", () => {
		for (const command of [
			'D=/tmp; printf -v D /etc; rm "$D/x"',
			'D=/tmp; echo $((D=2)); rm "$D/x"',
		]) {
			const unit = summary(command).find((entry) => entry.command === "rm");
			expect(unit).toMatchObject({ command: "rm", opaque: true });
		}
	});

	it("keeps container output options as writes", () => {
		const unit = first("docker compose config --output /tmp/compose.yml");
		expect(unit.effect).toBe("write");
		expect(unit.targets).toContainEqual({
			path: "/tmp/compose.yml",
			effect: "write",
			source: "operand",
		});
	});
});

/**
 * Regressions from the 2026-11-13 → 2026-12-02 approval log (46 asks, 12 of
 * them `unresolved path argument`). Replaying every logged command against the
 * parser took the still-asking count from 44 to 25; the cases below are the
 * false-positive classes that log exposed. The 25 that still ask are counted
 * in the record: SQL heredocs, shell-function calls, `node -e` / `python3 -c`,
 * `docker exec` outside the project, broken quoting, process substitution.
 */
describe("approval-log regressions (2026-11 → 12)", () => {
	it("treats an unresolved curl operand as an unknown URL, not a path", () => {
		for (const command of [
			`curl -s --max-time 20 "\${H[@]}" http://zzd.local:26080/adminapi/project/list?page=1`,
			'API=http://zzd.local:26080/adminapi; curl -s "$API/project/list"',
		]) {
			const unit = first(command);
			expect(unit).toMatchObject({ command: "curl", effect: "read", opaque: false });
			expect(unit.targets).toEqual([]);
		}
	});

	it("fails closed on an unresolved curl output flag", () => {
		// The old behaviour dropped the target silently, so the write was judged
		// against the working directory instead of wherever `$X` points.
		for (const command of [
			'curl -s -o "$X" http://example.com/x',
			'curl -s -o"$X/out" http://example.com/x',
			'curl -s --output="$X/out" http://example.com/x',
			'curl -s --output-dir "$X" -O http://example.com/x',
			'curl -s --output-dir="$X/out" -O http://example.com/x',
			'curl -s -D "$X" http://example.com/x',
			'curl --trace="$X/trace" http://example.com/x',
		]) {
			expect(first(command)).toMatchObject({
				command: "curl",
				opaque: true,
				note: "unresolved output target",
			});
		}
		expect(summary("curl -s -o /tmp/a.json http://example.com/x")[0]?.targets).toEqual([
			"write:/tmp/a.json",
		]);
		expect(summary("curl --output=/tmp/b.json http://example.com/x")[0]?.targets).toEqual([
			"write:/tmp/b.json",
		]);
		expect(summary("curl --stderr /tmp/curl.err http://example.com/x")[0]?.targets).toEqual([
			"write:/tmp/curl.err",
		]);
		expect(summary("curl --output-dir - -O http://example.com/x")[0]?.targets).toEqual([
			"write:/proj/-",
		]);
	});

	it("does not mistake curl's local file options for URL operands", () => {
		for (const command of [
			'curl --upload-file "$X/file" http://example.com/x',
			'curl --cacert "$X/ca.pem" http://example.com/x',
			'curl --config="$X/curlrc"',
		]) {
			expect(first(command)).toMatchObject({
				command: "curl",
				opaque: true,
				note: "unresolved path argument",
			});
		}
		expect(first("curl --cacert /tmp/ca.pem http://example.com/x").targets).toEqual([
			{ path: "/tmp/ca.pem", effect: "read", source: "operand" },
		]);
	});

	it("keeps `-o` a flag for the commands that define it that way", () => {
		// Both used to become a write to the next word (and its glob directory).
		const find = first("find . -maxdepth 2 -name '*.ptr' -o -name '*.pen'");
		expect(find).toMatchObject({ command: "find", effect: "read" });
		expect(find.targets.map((target) => target.effect)).toEqual(["read"]);
		const grep = first(String.raw`grep -o "not clustered yet[^\"]*" assets/index.js`);
		expect(grep).toMatchObject({ command: "grep", effect: "read" });
		expect(grep.targets.map((target) => `${target.effect}:${target.path}`)).toEqual([
			"read:/proj/assets/index.js",
		]);
	});

	it("treats shell keywords and grouping braces as structure", () => {
		const loop = summary(
			'for d in /a /b; do if [ -d "$d/node_modules" ]; then echo "$d"; fi; done',
		);
		expect(loop.map((unit) => unit.command).sort()).toEqual(["[", "[", "echo", "echo"]);
		expect(loop.every((unit) => unit.effect === "read")).toBe(true);
		const block = summary('[ -n "$r" ] && { echo "== $d =="; echo "$r"; }');
		expect(block.map((unit) => unit.command)).toEqual(["[", "echo", "echo"]);
		expect(first("[[ -d /tmp/x ]] && echo ok")).toMatchObject({
			command: "[[",
			effect: "read",
		});
	});

	it("resolves a glob to its literal prefix, not to the containing directory", () => {
		// `/tmp/snap*.txt` used to resolve to `/tmp` and hit the destructive
		// table as a "recursive delete of a temp root".
		expect(summary("rm -f /tmp/snap*.txt")[0]?.targets).toEqual(["write:/tmp/snap"]);
		expect(summary("rm -f *.log")[0]?.targets).toEqual(["write:/proj"]);
	});

	it("collects only the destination of a copy as a write", () => {
		const ln = summary("ln -sfn /opt/tool/node_modules /tmp/smoke/node_modules");
		expect(ln[0]?.targets).toEqual([
			"read:/opt/tool/node_modules",
			"write:/tmp/smoke/node_modules",
		]);
		// The only local operand is the source; the destination is remote.
		const scp = summary("scp -P 2158 -o BatchMode=yes /tmp/a.php andares@mix.zzdcn.com:/tmp/a.php");
		expect(scp[0]?.targets).toEqual(["read:/tmp/a.php"]);
		expect(summary("cp -t /tmp/out a b")[0]?.targets).toEqual([
			"write:/tmp/out",
			"read:/proj/a",
			"read:/proj/b",
		]);
		expect(summary("cp --target-directory=/outside /tmp/a")[0]?.targets).toEqual([
			"write:/outside",
			"read:/tmp/a",
		]);
		expect(summary("cp -t/outside /tmp/a")[0]?.targets).toEqual([
			"write:/outside",
			"read:/tmp/a",
		]);
		expect(summary("install -d /outside/a /tmp/out")[0]?.targets).toEqual([
			"write:/outside/a",
			"write:/tmp/out",
		]);
		// rsync can be a move, not just a copy.
		expect(summary("rsync --remove-source-files /outside/a /tmp/out")[0]?.targets).toEqual([
			"write:/outside/a",
			"write:/tmp/out",
		]);
	});
});
