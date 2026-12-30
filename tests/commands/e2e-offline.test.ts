import { spawnSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

/**
 * Real subprocess coverage for the two fully-offline commands (`decode` and
 * `completion`) — spawns the built CLI with `node dist/cli.js ...` and
 * asserts on its real stdout/exit code, rather than only testing the pure
 * helpers underneath. Both commands need no live network call, so they're
 * safe to run on every CI run without flakiness risk.
 */
describe("sdev decode / completion (subprocess e2e)", () => {
  const repoRoot = path.join(__dirname, "..", "..");
  const cliPath = path.join(repoRoot, "dist", "cli.js");

  beforeAll(() => {
    if (!fs.existsSync(cliPath)) {
      spawnSync("npm", ["run", "build"], { cwd: repoRoot, stdio: "inherit" });
    }
  });

  function run(args: string[]) {
    return spawnSync("node", [cliPath, ...args], { encoding: "utf-8", input: "" });
  }

  describe("decode", () => {
    it("decodes a bare base64 ScVal string and prints compact JSON by default", () => {
      const result = run(["decode", "--data", "AAAAAAAAAAE="]);
      expect(result.status).toBe(0);
      expect(result.stdout).not.toContain("\n  ");
      const output = JSON.parse(result.stdout);
      expect(output.decodedData).toBe(true);
      expect(output.decodedTopics).toEqual([]);
    });

    it("prints indented JSON when --pretty is passed", () => {
      const result = run(["decode", "--data", "AAAAAAAAAAE=", "--pretty"]);
      expect(result.status).toBe(0);
      expect(result.stdout).toContain("\n  ");
      const output = JSON.parse(result.stdout);
      expect(output.decodedData).toBe(true);
    });

    it("exits non-zero with no --data and no piped stdin", () => {
      const result = run(["decode"]);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("Provide --data");
    });
  });

  describe("completion", () => {
    it.each(["bash", "zsh", "fish"])("prints a %s completion script", (shell) => {
      const result = run(["completion", shell]);
      expect(result.status).toBe(0);
      expect(result.stdout.length).toBeGreaterThan(0);
      expect(result.stdout).toContain("sdev");
    });

    it("lists the supported shells with --list and no shell argument", () => {
      const result = run(["completion", "--list"]);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe("bash\nzsh\nfish\n");
    });

    it("exits non-zero when no shell and no --list is given", () => {
      const result = run(["completion"]);
      expect(result.status).toBe(1);
    });

    it("exits non-zero for an unsupported shell", () => {
      const result = run(["completion", "powershell"]);
      expect(result.status).toBe(1);
    });
  });
});
