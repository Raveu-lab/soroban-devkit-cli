import {
  countGeneratedFunctions,
  successMessage,
} from "../../src/commands/bindings";

describe("successMessage", () => {
  it("includes the exact output path passed to it", () => {
    expect(successMessage("/tmp/generated/CATEST_bindings.ts", 6)).toContain(
      "/tmp/generated/CATEST_bindings.ts"
    );
  });

  it("reports the path as given, not a re-derived one — the command reads it from BindingGenerator.outputPath() instead of recomputing the filename convention itself", () => {
    const path = "./generated/CBZOOLSC_bindings.ts";
    expect(successMessage(path, 6)).toBe(
      `Bindings written to ${path} (6 functions)`
    );
  });

  it("uses the singular for a single function", () => {
    expect(successMessage("./generated/CATEST_bindings.ts", 1)).toBe(
      "Bindings written to ./generated/CATEST_bindings.ts (1 function)"
    );
  });

  it("reports zero functions in the plural", () => {
    expect(successMessage("./generated/CATEST_bindings.ts", 0)).toBe(
      "Bindings written to ./generated/CATEST_bindings.ts (0 functions)"
    );
  });
});

describe("countGeneratedFunctions", () => {
  it("counts one generated method per simulator.simulate call, not the constructor", () => {
    const bindingsContent = `
export class GeneratedContract {
  constructor(network, contractId = CONTRACT_ID) {
    this.simulator = new ContractSimulator(network);
    this.contractId = contractId;
  }

  async transfer(callerAddress) {
    return this.simulator.simulate(
      this.contractId,
      "transfer",
      this.encoder.encodeArgs([]),
      callerAddress
    );
  }

  async balance(callerAddress) {
    return this.simulator.simulate(
      this.contractId,
      "balance",
      this.encoder.encodeArgs([]),
      callerAddress
    );
  }
}
`;

    expect(countGeneratedFunctions(bindingsContent)).toBe(2);
  });

  it("returns zero when no methods were generated", () => {
    expect(countGeneratedFunctions("export class GeneratedContract {}")).toBe(0);
  });
});
