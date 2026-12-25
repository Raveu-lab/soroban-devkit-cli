import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { Command } from "commander";
import {
  formatValidationResult,
  buildDefaultConfigContent,
  registerConfig,
} from "../../src/commands/config";
import { parseConfig, validateConfig, CONFIG_FILE } from "../../src/utils/config";

describe("formatValidationResult", () => {
  it("lists every error, one per line", () => {
    const output = formatValidationResult([
      'network: "mainet" is not a valid network',
      "pollingIntervalMs: must be a positive integer, got -1",
    ]);
    expect(output).toContain('network: "mainet" is not a valid network');
    expect(output).toContain("pollingIntervalMs: must be a positive integer, got -1");
    expect(output.split("\n")).toHaveLength(2);
  });

  it("returns a single-line result for one error", () => {
    const output = formatValidationResult(["contracts: must be an array of strings"]);
    expect(output).toContain("contracts: must be an array of strings");
  });
});

describe("buildDefaultConfigContent", () => {
  it("produces a file sdev config validate accepts as-is", () => {
    // The whole point of `config init` is a working starting point — a
    // scaffold that config validate immediately rejects would be worse
    // than no scaffold at all.
    const content = buildDefaultConfigContent();
    const parsed = parseConfig(content);
    expect("config" in parsed).toBe(true);
    if ("config" in parsed) {
      expect(validateConfig(parsed.config)).toEqual([]);
    }
  });

  it("defaults to testnet", () => {
    const parsed = parseConfig(buildDefaultConfigContent());
    expect("config" in parsed && parsed.config.network).toBe("testnet");
  });

  it("ends with a trailing newline, like a hand-written JSON file would", () => {
    expect(buildDefaultConfigContent().endsWith("\n")).toBe(true);
  });

  it("is valid JSON with 2-space indentation, matching this project's style", () => {
    const content = buildDefaultConfigContent();
    expect(content).toBe(JSON.stringify(JSON.parse(content), null, 2) + "\n");
  });
});

describe("sdev config init overwrite protection", () => {
  let tmpDir: string;
  let originalCwd: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sdev-config-init-test-"));
    originalCwd = process.cwd();
    process.chdir(tmpDir);
    jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    jest.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.exitCode = undefined;
  });

  it("running init twice fails with an actionable --force message", async () => {
    const program = new Command();
    registerConfig(program);

    await program.parseAsync(["node", "sdev", "config", "init"]);
    expect(process.exitCode).toBeUndefined();
    expect(fs.existsSync(path.join(tmpDir, CONFIG_FILE))).toBe(true);

    await program.parseAsync(["node", "sdev", "config", "init"]);

    expect(process.exitCode).toBe(1);
    expect(process.stderr.write).toHaveBeenCalledWith(
      "✖ sdev.config.json already exists — pass --force to overwrite it\n"
    );
  });
});

describe("config add-alias", () => {
  const REAL_TOKEN_ID = "CCEQRERHTDQU5Q45JRBRWSFF6QS22TWRURAIOH27FK23ZPOB6YNXRHSX";
  const REAL_MULTISIG_ID = "CCJZKGFUIHYBKZNGO4AW5HHYPJ4PLVYDJ2B342BLG3V5J23KI3CIAKUO";

  let tmpDir: string;
  let originalCwd: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sdev-config-test-"));
    originalCwd = process.cwd();
    process.chdir(tmpDir);
    jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    jest.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.exitCode = undefined;
  });

  it("persists both aliases across two sequential calls", async () => {
    const program = new Command();
    registerConfig(program);

    await program.parseAsync(["node", "sdev", "config", "add-alias", "token", REAL_TOKEN_ID]);
    expect(process.exitCode).toBeUndefined();

    await program.parseAsync([
      "node",
      "sdev",
      "config",
      "add-alias",
      "multisig",
      REAL_MULTISIG_ID,
    ]);
    expect(process.exitCode).toBeUndefined();

    const parsed = parseConfig(fs.readFileSync(path.join(tmpDir, CONFIG_FILE), "utf-8"));
    expect("config" in parsed).toBe(true);
    if ("config" in parsed) {
      expect(parsed.config.aliases).toEqual({
        token: REAL_TOKEN_ID,
        multisig: REAL_MULTISIG_ID,
      });
    }
  });

  it("overwrites an existing alias when the same name is added again", async () => {
    const program = new Command();
    registerConfig(program);

    await program.parseAsync(["node", "sdev", "config", "add-alias", "token", REAL_TOKEN_ID]);
    await program.parseAsync([
      "node",
      "sdev",
      "config",
      "add-alias",
      "multisig",
      REAL_MULTISIG_ID,
    ]);
    await program.parseAsync(["node", "sdev", "config", "add-alias", "token", REAL_MULTISIG_ID]);

    expect(process.exitCode).toBeUndefined();
    expect(process.stderr.write).not.toHaveBeenCalled();

    const parsed = parseConfig(fs.readFileSync(path.join(tmpDir, CONFIG_FILE), "utf-8"));
    expect("config" in parsed).toBe(true);
    if ("config" in parsed) {
      expect(parsed.config.aliases).toEqual({
        token: REAL_MULTISIG_ID,
        multisig: REAL_MULTISIG_ID,
      });
    }
  });
  it.each([
    ["name", ["node", "sdev", "config", "add-alias"]],
    ["contractId", ["node", "sdev", "config", "add-alias", "token"]],
  ])("reports missing required argument %s", async (argumentName, argv) => {
    const program = new Command().exitOverride();
    registerConfig(program);

    try {
      await program.parseAsync(argv);
      throw new Error("expected Commander to reject missing arguments");
    } catch (error) {
      expect(error).toMatchObject({
        code: "commander.missingArgument",
        exitCode: 1,
      });
      expect((error as Error).message).toContain(
        `missing required argument '${argumentName}'`
      );
    }
  });

  it("prints the resolved config path without requiring the file to exist", async () => {
    expect(fs.existsSync(path.join(tmpDir, CONFIG_FILE))).toBe(false);

    const program = new Command();
    registerConfig(program);
    await program.parseAsync(["node", "sdev", "config", "path"]);

    expect(process.exitCode).toBeUndefined();
    expect(process.stdout.write).toHaveBeenCalledWith(
      path.join(tmpDir, CONFIG_FILE) + "\n",
    );
  });
});

describe("config validate", () => {
  let tmpDir: string;
  let originalCwd: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sdev-config-validate-test-"));
    originalCwd = process.cwd();
    process.chdir(tmpDir);
    jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    jest.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.exitCode = undefined;
  });

  it("treats a missing config file as valid and exits successfully", async () => {
    const program = new Command();
    registerConfig(program);

    await program.parseAsync(["node", "sdev", "config", "validate"]);

    expect(process.exitCode).toBeUndefined();
    expect(process.stdout.write).toHaveBeenCalledWith(
      expect.stringContaining("No sdev.config.json found")
    );
  });
});

