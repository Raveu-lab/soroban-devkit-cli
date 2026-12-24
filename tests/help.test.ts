import { Command } from "commander";
import { registerSimulate } from "../src/commands/simulate";
import { registerDecode } from "../src/commands/decode";
import { registerMonitor } from "../src/commands/monitor";
import { registerBindings } from "../src/commands/bindings";
import { registerChain } from "../src/commands/chain";
import { registerCompletion } from "../src/commands/completion";
import { registerConfig } from "../src/commands/config";

/**
 * Builds the real top-level program the same way src/cli.ts does (minus
 * .version(), which reads package.json's version — irrelevant to the help
 * text and would make this snapshot churn on every version bump).
 */
function buildRealProgram(): Command {
  const program = new Command();
  program
    .name("sdev")
    .description("Soroban DevKit CLI — developer tooling for Soroban smart contracts on Stellar");

  registerSimulate(program);
  registerDecode(program);
  registerMonitor(program);
  registerBindings(program);
  registerChain(program);
  registerCompletion(program);
  registerConfig(program);
  return program;
}

describe("sdev --help", () => {
  it("matches the full top-level help output", () => {
    const help = buildRealProgram().helpInformation();
    expect(help).toMatchSnapshot();
  });
});
