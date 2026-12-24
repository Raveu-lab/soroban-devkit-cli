import { Command } from "commander";
import { ContractSimulator } from "@soroban-devkit/core";
import { parseSteps, registerChain } from "../../src/commands/chain";

jest.mock("@soroban-devkit/core", () => ({
  ...jest.requireActual("@soroban-devkit/core"),
  ContractSimulator: jest.fn(),
}));

describe("parseSteps", () => {
  it("parses a JSON array of steps", () => {
    const steps = parseSteps(
      '[{"contract":"CABC","method":"approve","args":["GXYZ","1000000"],"caller":"GABC"}]'
    );
    expect(steps).toEqual([
      { contract: "CABC", method: "approve", args: ["GXYZ", "1000000"], caller: "GABC" },
    ]);
  });

  it("defaults a missing args field to an empty array", () => {
    const steps = parseSteps('[{"contract":"CABC","method":"get","caller":"GABC"}]');
    expect(steps[0].args).toEqual([]);
  });

  it("parses multiple steps in order", () => {
    const steps = parseSteps(
      '[{"contract":"C1","method":"m1","caller":"G1"},{"contract":"C2","method":"m2","caller":"G2"}]'
    );
    expect(steps).toHaveLength(2);
    expect(steps[0].method).toBe("m1");
    expect(steps[1].method).toBe("m2");
  });

  it("throws a descriptive error for invalid JSON", () => {
    expect(() => parseSteps("not json")).toThrow("--steps must be valid JSON");
  });

  it("throws for a JSON value that is not an array", () => {
    expect(() => parseSteps('{"contract":"CABC"}')).toThrow("--steps must be a JSON array");
  });

  it("parses an empty array as zero steps", () => {
    expect(parseSteps("[]")).toEqual([]);
  });

  it("throws identifying which step is missing a required field", () => {
    expect(() => parseSteps('[{"contract":"CABC","caller":"GABC"}]')).toThrow(
      'step 0 is missing "method"'
    );
  });

  it("throws identifying a later invalid step by index", () => {
    expect(() =>
      parseSteps('[{"contract":"C1","method":"m1","caller":"G1"},{"contract":"C2"}]')
    ).toThrow('step 1 is missing "method"');
  });
});

describe("sdev chain with an empty --steps array", () => {
  beforeEach(() => {
    jest.spyOn(process.stdout, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.exitCode = undefined;
  });

  it("succeeds with a nothing-to-do message instead of erroring", async () => {
    const program = new Command();
    registerChain(program);

    await program.parseAsync(["node", "sdev", "chain", "--steps", "[]"]);

    expect(process.exitCode).toBe(0);
    expect(process.stdout.write).toHaveBeenCalledWith(
      expect.stringContaining("Nothing to do")
    );
    expect(ContractSimulator).not.toHaveBeenCalled();
  });

  it("prints an empty JSON array when --json is set", async () => {
    const program = new Command();
    registerChain(program);

    await program.parseAsync(["node", "sdev", "chain", "--steps", "[]", "--json"]);

    expect(process.exitCode).toBe(0);
    expect(process.stdout.write).toHaveBeenCalledWith("[]\n");
    expect(ContractSimulator).not.toHaveBeenCalled();
  });
});

describe("sdev chain --continue-on-failure", () => {
  const STEPS = '[{"contract":"CABC","method":"get","caller":"GABC"}]';

  beforeEach(() => {
    jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    jest.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.exitCode = undefined;
  });

  it("stops at the first failure by default (stopOnFailure: true)", async () => {
    const simulateSequence = jest.fn().mockResolvedValue([{ success: true }]);
    jest.mocked(ContractSimulator).mockImplementation(() => ({ simulateSequence }) as never);
    const program = new Command();
    registerChain(program);

    await program.parseAsync(["node", "sdev", "chain", "--steps", STEPS]);

    expect(simulateSequence).toHaveBeenCalledWith(expect.anything(), { stopOnFailure: true });
  });

  it("passes stopOnFailure: false when --continue-on-failure is set", async () => {
    const simulateSequence = jest.fn().mockResolvedValue([{ success: true }]);
    jest.mocked(ContractSimulator).mockImplementation(() => ({ simulateSequence }) as never);
    const program = new Command();
    registerChain(program);

    await program.parseAsync([
      "node",
      "sdev",
      "chain",
      "--steps",
      STEPS,
      "--continue-on-failure",
    ]);

    expect(simulateSequence).toHaveBeenCalledWith(expect.anything(), { stopOnFailure: false });
  });
});
