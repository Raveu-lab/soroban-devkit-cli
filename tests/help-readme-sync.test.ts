import * as fs from "fs";
import * as path from "path";
import { Command } from "commander";
import { registerSimulate } from "../src/commands/simulate";
import { registerDecode } from "../src/commands/decode";
import { registerMonitor } from "../src/commands/monitor";
import { registerBindings } from "../src/commands/bindings";
import { registerChain } from "../src/commands/chain";
import { registerCompletion } from "../src/commands/completion";
import { registerConfig } from "../src/commands/config";

/**
 * Every "sdev ..." path reachable in the real Commander tree, both leaf
 * commands (e.g. "sdev config path") and the groups above them (e.g.
 * "sdev config", "sdev bindings") — the README documents some commands by
 * their group name rather than their full invocation.
 */
function collectRealCommandPaths(command: Command, prefix: string, out: Set<string>): void {
  for (const sub of command.commands) {
    const full = `${prefix} ${sub.name()}`;
    out.add(full);
    collectRealCommandPaths(sub, full, out);
  }
}

describe("README command headings stay in sync with the real `sdev --help` command set", () => {
  it("documents a real Commander-registered command for every `sdev ...` heading in README's Commands section", () => {
    const program = new Command();
    program.name("sdev");
    registerSimulate(program);
    registerDecode(program);
    registerMonitor(program);
    registerBindings(program);
    registerChain(program);
    registerCompletion(program);
    registerConfig(program);

    const realPaths = new Set<string>(["sdev"]);
    collectRealCommandPaths(program, "sdev", realPaths);

    const readme = fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf-8");
    // Bounded to the "## Commands" section specifically: the README also
    // mentions `sdev replay`/`sdev diff` under Roadmap for commands that
    // don't exist yet, which must not be treated as drift.
    const commandsSection = readme.split(/\n## Commands\n/)[1]?.split(/\n## /)[0] ?? "";
    expect(commandsSection).not.toBe("");

    const headings = [...commandsSection.matchAll(/^### `(sdev [a-z][a-z0-9 -]*)`$/gm)].map(
      (m) => m[1],
    );
    expect(headings.length).toBeGreaterThan(0);

    for (const heading of headings) {
      expect(realPaths.has(heading)).toBe(true);
    }
  });
});
