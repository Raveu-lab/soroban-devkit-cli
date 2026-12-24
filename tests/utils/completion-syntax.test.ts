import { spawnSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { getCompletionScript, Shell } from "../../src/utils/completion";

/**
 * completion.test.ts checks the COMMANDS table stays in sync with the real
 * CLI, but never confirmed the generated bash/zsh/fish scripts are
 * themselves syntactically valid for their shell — a template typo (an
 * unbalanced quote, a stray brace) would pass that test while producing a
 * script that fails the moment a user sources it.
 *
 * Shell availability in CI: the build/test stage runs inside the
 * `node:20-alpine` image (see Dockerfile's cli-builder stage), which ships
 * only busybox `ash` — none of bash, zsh or fish are installed there. So in
 * CI every case below is skipped; this test only exercises the syntax
 * check on a machine that has the shell installed (e.g. locally, or on
 * ubuntu-latest outside the container).
 */
function shellSyntaxCheckArgs(shell: Shell): string[] {
  switch (shell) {
    case "bash":
      return ["-n"];
    case "zsh":
      return ["-n"];
    case "fish":
      // fish has no bare syntax-only flag; --no-execute parses without
      // running, which is fish's equivalent of `bash -n` / `zsh -n`.
      return ["--no-execute"];
  }
}

function isShellInstalled(shell: Shell): boolean {
  return spawnSync(shell, ["--version"]).error === undefined;
}

describe("generated completion scripts are syntactically valid for their shell", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sdev-completion-syntax-"));

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it.each<Shell>(["bash", "zsh", "fish"])("%s", (shell) => {
    if (!isShellInstalled(shell)) {
      // Documented above: CI's node:20-alpine image has none of these
      // installed, so this is the expected path there.
      return;
    }

    const script = getCompletionScript(shell);
    const scriptPath = path.join(tmpDir, `sdev-completion.${shell}`);
    fs.writeFileSync(scriptPath, script);

    const result = spawnSync(shell, [...shellSyntaxCheckArgs(shell), scriptPath], {
      encoding: "utf-8",
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  });
});
