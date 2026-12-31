import fs from "fs";
import os from "os";
import path from "path";
import { version } from "../package.json";
import { CONFIG_FILE } from "../src/utils/config";

/** Thrown by the mocked process.exit so Commander's --version exit stops the run. */
class ExitSignal extends Error {
  constructor(readonly code: number | undefined) {
    super(`process.exit(${code})`);
  }
}

/**
 * Semver 2.0.0 — MAJOR.MINOR.PATCH with optional pre-release and build
 * metadata. Anchored so the whole trimmed output has to be a version string:
 * a regression that adds a prefix or suffix (`sdev 0.1.0`, `v0.1.0`,
 * `0.1.0\n...`) fails to match rather than passing on a substring.
 */
const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

describe("sdev --version", () => {
  let tmpDir: string;
  let originalCwd: string;
  let originalArgv: string[];

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sdev-version-test-"));
    originalCwd = process.cwd();
    originalArgv = process.argv;
    process.chdir(tmpDir);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.argv = originalArgv;
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  /** Run the CLI with `--version`, capturing stdout, the exit signal, and every path the CLI touched. */
  function runVersionCommand(): {
    exit: ExitSignal | undefined;
    stdout: string;
    touchedPaths: string[];
  } {
    let stdout = "";
    jest.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      stdout += String(chunk);
      return true;
    });
    jest.spyOn(process, "exit").mockImplementation((code) => {
      throw new ExitSignal(code as number | undefined);
    });
    const touchedPaths: string[] = [];
    for (const method of ["existsSync", "readFileSync"] as const) {
      const real = fs[method] as (p: fs.PathLike, ...rest: never[]) => unknown;
      jest.spyOn(fs, method).mockImplementation(((p: fs.PathLike, ...rest: never[]) => {
        touchedPaths.push(String(p));
        return real(p, ...rest);
      }) as never);
    }

    process.argv = ["node", "sdev", "--version"];
    let exit: ExitSignal | undefined;
    jest.isolateModules(() => {
      try {
        require("../src/cli");
      } catch (err) {
        if (!(err instanceof ExitSignal)) throw err;
        exit = err;
      }
    });

    return { exit, stdout, touchedPaths };
  }

  it("prints the package version from an empty directory without touching sdev.config.json", () => {
    expect(fs.readdirSync(tmpDir)).toEqual([]);

    const { exit, stdout, touchedPaths } = runVersionCommand();

    expect(exit?.code).toBe(0);
    expect(stdout.trim()).toBe(version);
    expect(touchedPaths.filter((p) => p.endsWith(CONFIG_FILE))).toEqual([]);
  });

  it("prints a parseable semver string other tooling could rely on", () => {
    const { exit, stdout } = runVersionCommand();

    expect(exit?.code).toBe(0);
    expect(stdout.trim()).toMatch(SEMVER_PATTERN);
  });
});
