import * as fs from "fs";
import * as path from "path";
import { Command } from "commander";
import { BindingGenerator } from "@soroban-devkit/core";
import { printSuccess, printError, extractErrorMessage } from "../utils/format";
import { loadConfig, resolveContractId } from "../utils/config";
import { resolveNetworkConfig } from "../utils/network";

/**
 * Build the success message printed after bindings are written.
 * Public so it can be tested in isolation.
 */
export function successMessage(outputPath: string, functionCount: number): string {
  const noun = functionCount === 1 ? "function" : "functions";
  return `Bindings written to ${outputPath} (${functionCount} ${noun})`;
}

/**
 * Count the contract methods in the bindings source returned by
 * BindingGenerator.generate(). Each generated method delegates through
 * exactly one `this.simulator.simulate(...)` call, so counting those calls
 * matches the number of methods in the written file exactly.
 * Public so it can be tested in isolation.
 */
export function countGeneratedFunctions(bindingsContent: string): number {
  return bindingsContent.match(/this\.simulator\.simulate\(/g)?.length ?? 0;
}

/**
 * Generate TypeScript bindings from a deployed contract's on-chain WASM spec.
 *
 * @example
 * ```bash
 * sdev bindings generate --network testnet --contract CXXXXX --output ./generated
 * ```
 */
export function registerBindings(program: Command): void {
  const bindings = program
    .command("bindings")
    .description("Generate TypeScript bindings from a deployed Soroban contract");

  bindings
    .command("generate")
    .description("Generate TypeScript bindings from a contract's on-chain WASM spec")
    .requiredOption("--contract <id>", "Contract ID in C... format")
    .option("--output <dir>", "Output directory for generated files", "./generated")
    .option("--out <path>", "Explicit output file path, overriding the derived filename")
    .option("--network <network>", "Network: mainnet | testnet | futurenet | local")
    .option("--rpc-url <url>", "Custom RPC endpoint (overrides --network)")
    .action(async (opts) => {
      try {
        const config = loadConfig();
        const network = opts.network ?? config.network ?? "testnet";
        const contractId = resolveContractId(opts.contract, config);
        const networkConfig = resolveNetworkConfig(network, opts.rpcUrl, config.rpcHeaders);
        const outputDir = opts.out ? path.dirname(opts.out) : opts.output;
        const gen = new BindingGenerator({
          contractId,
          outputDir,
          network: networkConfig,
        });
        const bindingsContent = await gen.generate();
        let outputPath = gen.outputPath();
        if (opts.out && path.resolve(outputPath) !== path.resolve(opts.out)) {
          fs.mkdirSync(path.dirname(opts.out), { recursive: true });
          fs.renameSync(outputPath, opts.out);
          outputPath = opts.out;
        }
        printSuccess(
          successMessage(outputPath, countGeneratedFunctions(bindingsContent))
        );
      } catch (err) {
        printError(extractErrorMessage(err));
        process.exitCode = 1;
      }
    });
}
