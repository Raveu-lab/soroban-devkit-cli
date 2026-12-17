import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import {
  loadConfig,
  parseConfig,
  resolveContractId,
  validateConfig,
  addAlias,
  CONFIG_FILE,
} from "../../src/utils/config";

describe("loadConfig", () => {
  let tmpDir: string;
  let originalCwd: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sdev-test-"));
    originalCwd = process.cwd();
    process.chdir(tmpDir);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true });
  });

  it("returns an empty object when no config file exists", () => {
    expect(loadConfig()).toEqual({});
  });

  it("reads network from config file", () => {
    fs.writeFileSync(path.join(tmpDir, CONFIG_FILE), JSON.stringify({ network: "mainnet" }));
    expect(loadConfig().network).toBe("mainnet");
  });

  it("reads contracts array from config file", () => {
    fs.writeFileSync(path.join(tmpDir, CONFIG_FILE), JSON.stringify({ contracts: ["CABC", "CXYZ"] }));
    expect(loadConfig().contracts).toEqual(["CABC", "CXYZ"]);
  });

  it("reads pollingIntervalMs from config file", () => {
    fs.writeFileSync(path.join(tmpDir, CONFIG_FILE), JSON.stringify({ pollingIntervalMs: 3000 }));
    expect(loadConfig().pollingIntervalMs).toBe(3000);
  });

  it("returns empty object for malformed JSON without throwing", () => {
    fs.writeFileSync(path.join(tmpDir, CONFIG_FILE), "{ invalid json }");
    expect(() => loadConfig()).not.toThrow();
    expect(loadConfig()).toEqual({});
  });

  it("reads aliases from config file", () => {
    fs.writeFileSync(
      path.join(tmpDir, CONFIG_FILE),
      JSON.stringify({ aliases: { token: "CABC" } })
    );
    expect(loadConfig().aliases).toEqual({ token: "CABC" });
  });

  it("reads rpcHeaders from config file", () => {
    fs.writeFileSync(
      path.join(tmpDir, CONFIG_FILE),
      JSON.stringify({ rpcHeaders: { "X-Api-Key": "secret" } })
    );
    expect(loadConfig().rpcHeaders).toEqual({ "X-Api-Key": "secret" });
  });
});

describe("parseConfig", () => {
  it("parses a JSON object into a config", () => {
    expect(parseConfig('{"network":"testnet"}')).toEqual({ config: { network: "testnet" } });
  });

  it("reports malformed JSON as an error, not a thrown exception", () => {
    const result = parseConfig("{ invalid json }");
    expect(result).toHaveProperty("error");
    expect((result as { error: string }).error).toContain("could not parse");
  });

  it.each([
    ["null", "null"],
    ["an array", "[]"],
    ["a string", '"testnet"'],
    ["a number", "5"],
  ])("rejects %s — valid JSON, but not an object", (_label, raw) => {
    // JSON.parse("null") returns null, which loadConfig used to hand back
    // as-is — every command then crashed on `config.network` with
    // "Cannot read properties of null".
    const result = parseConfig(raw);
    expect(result).toHaveProperty("error");
    expect((result as { error: string }).error).toContain("JSON object");
  });
});

describe("loadConfig with a non-object config file", () => {
  let tmpDir: string;
  let originalCwd: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sdev-test-"));
    originalCwd = process.cwd();
    process.chdir(tmpDir);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true });
  });

  it("returns an empty object for a file containing null, instead of null", () => {
    fs.writeFileSync(path.join(tmpDir, CONFIG_FILE), "null");
    expect(loadConfig()).toEqual({});
  });

  it("returns an empty object for a file containing an array", () => {
    fs.writeFileSync(path.join(tmpDir, CONFIG_FILE), "[]");
    expect(loadConfig()).toEqual({});
  });

  // #104 — confirm loadConfig() emits a clear, specific warning when the
  // file is valid JSON but not an object (e.g. an array or null).
  // Previously, JSON.parse("null") returned null and was handed back
  // as-is — every command then crashed on `config.network` with
  // "Cannot read properties of null" rather than a helpful message.
  it.each([
    ["null", "null"],
    ["an array", "[]"],
    ["a bare string", '"testnet"'],
    ["a number", "42"],
  ])(
    "writes a clear warning to stderr when the config file contains %s instead of an object",
    (_label, raw) => {
      fs.writeFileSync(path.join(tmpDir, CONFIG_FILE), raw);

      const stderrChunks: string[] = [];
      const originalWrite = process.stderr.write.bind(process.stderr);
      jest
        .spyOn(process.stderr, "write")
        .mockImplementation((chunk: string | Uint8Array, ...args: unknown[]): boolean => {
          stderrChunks.push(typeof chunk === "string" ? chunk : chunk.toString());
          return originalWrite(chunk, ...(args as Parameters<typeof originalWrite>).slice(1));
        });

      loadConfig();

      jest.restoreAllMocks();

      const warning = stderrChunks.join("");
      // The message must name the specific problem ("JSON object") so a
      // developer immediately knows what to fix, not just "something is wrong".
      expect(warning).toContain("must contain a JSON object");
    }
  );
});

describe("resolveContractId", () => {
  it("resolves a known alias to its contract ID", () => {
    expect(resolveContractId("token", { aliases: { token: "CABC" } })).toBe("CABC");
  });

  it("returns the input unchanged when it is not a known alias", () => {
    expect(resolveContractId("CXYZ", { aliases: { token: "CABC" } })).toBe("CXYZ");
  });

  it("returns the input unchanged when no aliases are configured", () => {
    expect(resolveContractId("CXYZ", {})).toBe("CXYZ");
  });

  it("is case-sensitive — an alias only matches an exact key", () => {
    expect(resolveContractId("Token", { aliases: { token: "CABC" } })).toBe("Token");
  });
});

describe("validateConfig", () => {
  it("returns no errors for an empty config", () => {
    expect(validateConfig({})).toEqual([]);
  });

  // Real deployed contract IDs from soroban-devkit-contracts' ADDRESSES.md —
  // the point of the strkey checks below is that a string merely shaped
  // like "CABC..." is not good enough, so the "valid config" fixture needs
  // genuine strkeys too, not placeholders that happen to start with C.
  const REAL_TOKEN_ID = "CCEQRERHTDQU5Q45JRBRWSFF6QS22TWRURAIOH27FK23ZPOB6YNXRHSX";
  const REAL_MULTISIG_ID = "CCJZKGFUIHYBKZNGO4AW5HHYPJ4PLVYDJ2B342BLG3V5J23KI3CIAKUO";

  it("returns no errors for a fully valid config", () => {
    const errors = validateConfig({
      network: "testnet",
      contracts: [REAL_TOKEN_ID, REAL_MULTISIG_ID],
      pollingIntervalMs: 5000,
      aliases: { token: REAL_TOKEN_ID },
      rpcHeaders: { "X-Api-Key": "secret" },
    });
    expect(errors).toEqual([]);
  });

  it("rejects a misspelled key instead of silently ignoring it", () => {
    // The whole point of this command is catching config mistakes at the
    // config, and a misspelled key is the most common one. pollingInterval
    // (missing the Ms) is never read, so monitor silently falls back to
    // adaptive polling and nothing ever reports the typo.
    const errors = validateConfig({ pollingInterval: 5000 } as never);
    expect(errors.some((e) => e.includes("pollingInterval"))).toBe(true);
  });

  it("names the valid keys when reporting an unknown one", () => {
    const errors = validateConfig({ alias: { dao: "CABC" } } as never);
    expect(errors.some((e) => e.includes("aliases"))).toBe(true);
  });

  it("reports every unknown key, not just the first", () => {
    const errors = validateConfig({ wat: 1, lol: 2 } as never);
    expect(errors.some((e) => e.includes("wat"))).toBe(true);
    expect(errors.some((e) => e.includes("lol"))).toBe(true);
  });

  it("rejects an unknown network name", () => {
    // A typo here (e.g. "mainet") previously loaded silently and only
    // surfaced much later as an opaque error deep inside whatever command
    // happened to call resolveNetworkConfig() — not at config-load time,
    // where the mistake actually is.
    const errors = validateConfig({ network: "mainet" as never });
    expect(errors.some((e) => e.includes("network"))).toBe(true);
  });

  it("rejects a non-integer pollingIntervalMs", () => {
    const errors = validateConfig({ pollingIntervalMs: 3000.5 });
    expect(errors.some((e) => e.includes("pollingIntervalMs"))).toBe(true);
  });

  it("rejects a non-positive pollingIntervalMs", () => {
    const errors = validateConfig({ pollingIntervalMs: 0 });
    expect(errors.some((e) => e.includes("pollingIntervalMs"))).toBe(true);
  });

  it("rejects contracts that isn't an array", () => {
    const errors = validateConfig({ contracts: "CABC" as never });
    expect(errors.some((e) => e.includes("contracts"))).toBe(true);
  });

  it("rejects a contracts array containing a non-string", () => {
    const errors = validateConfig({ contracts: [REAL_TOKEN_ID, 5 as never] });
    expect(errors.some((e) => e.includes("contracts"))).toBe(true);
  });

  it("rejects a contracts entry that isn't a valid contract ID", () => {
    // 56 characters, starts with C, but not a real strkey — base32 excludes
    // 0/1/8/9, and this is the exact placeholder an external PR used in an
    // example config, which sdev config validate couldn't catch before.
    const errors = validateConfig({
      contracts: ["CABCDEF01234567890ABCDEF01234567890ABCDEF01234567890AB"],
    });
    expect(errors.some((e) => e.includes("contracts"))).toBe(true);
  });

  it("rejects aliases that isn't a plain object", () => {
    const errors = validateConfig({ aliases: ["CABC"] as never });
    expect(errors.some((e) => e.includes("aliases"))).toBe(true);
  });

  it("rejects an aliases value that isn't a string", () => {
    const errors = validateConfig({ aliases: { token: 5 as never } });
    expect(errors.some((e) => e.includes("aliases"))).toBe(true);
  });

  it("rejects an aliases value that isn't a valid contract ID", () => {
    const errors = validateConfig({
      aliases: { token: "CABCDEF01234567890ABCDEF01234567890ABCDEF01234567890AB" },
    });
    expect(errors.some((e) => e.includes("aliases") && e.includes("token"))).toBe(true);
  });

  it("names the specific alias that's invalid, not just that one is", () => {
    const errors = validateConfig({
      aliases: {
        token: REAL_TOKEN_ID,
        multisig: "CABCDEF01234567890ABCDEF01234567890ABCDEF01234567890AB",
      },
    });
    expect(errors.some((e) => e.includes("multisig"))).toBe(true);
    expect(errors.some((e) => e.includes("token"))).toBe(false);
  });

  it("rejects rpcHeaders that isn't a plain object", () => {
    const errors = validateConfig({ rpcHeaders: ["X-Api-Key"] as never });
    expect(errors.some((e) => e.includes("rpcHeaders"))).toBe(true);
  });

  it("rejects an rpcHeaders value that isn't a string", () => {
    const errors = validateConfig({ rpcHeaders: { "X-Api-Key": 5 as never } });
    expect(errors.some((e) => e.includes("rpcHeaders"))).toBe(true);
  });

  it("reports every error at once, not just the first", () => {
    const errors = validateConfig({
      network: "bogus" as never,
      pollingIntervalMs: -1,
    });
    expect(errors.length).toBeGreaterThanOrEqual(2);
  });
});

describe("addAlias", () => {
  const REAL_TOKEN_ID = "CCEQRERHTDQU5Q45JRBRWSFF6QS22TWRURAIOH27FK23ZPOB6YNXRHSX";
  const REAL_MULTISIG_ID = "CCJZKGFUIHYBKZNGO4AW5HHYPJ4PLVYDJ2B342BLG3V5J23KI3CIAKUO";

  it("adds an alias to a config with no existing aliases", () => {
    const updated = addAlias({}, "token", REAL_TOKEN_ID);
    expect(updated.aliases).toEqual({ token: REAL_TOKEN_ID });
  });

  it("adds an alias alongside existing ones, without dropping them", () => {
    const updated = addAlias({ aliases: { token: REAL_TOKEN_ID } }, "multisig", REAL_MULTISIG_ID);
    expect(updated.aliases).toEqual({ token: REAL_TOKEN_ID, multisig: REAL_MULTISIG_ID });
  });

  it("overwrites an existing alias of the same name", () => {
    const updated = addAlias({ aliases: { token: REAL_TOKEN_ID } }, "token", REAL_MULTISIG_ID);
    expect(updated.aliases).toEqual({ token: REAL_MULTISIG_ID });
  });

  it("leaves every other field untouched", () => {
    const updated = addAlias(
      { network: "mainnet", pollingIntervalMs: 5000 },
      "token",
      REAL_TOKEN_ID
    );
    expect(updated.network).toBe("mainnet");
    expect(updated.pollingIntervalMs).toBe(5000);
  });

  it("does not mutate the config object passed in", () => {
    const original = { aliases: { token: REAL_TOKEN_ID } };
    addAlias(original, "multisig", REAL_MULTISIG_ID);
    expect(original.aliases).toEqual({ token: REAL_TOKEN_ID });
  });
});
