import { Command } from "commander";
import { ContractMonitor, isValidContractId } from "@soroban-devkit/core";
import {
  printEvent,
  printEventJson,
  printError,
  extractErrorMessage,
  formatWatchBanner,
} from "../utils/format";
import { SdevConfig, loadConfig, resolveContractId } from "../utils/config";
import { resolveNetworkConfig } from "../utils/network";

/**
 * Resolve each --contract value against sdev.config.json's aliases, then
 * validate the result. Catches a typo'd alias or a malformed address here,
 * with a message naming the offending value, instead of letting it reach
 * ContractMonitor and surface as an opaque RPC error once polling starts.
 */
export function resolveAndValidateContractIds(
  idsOrAliases: string[],
  config: SdevConfig
): string[] {
  return idsOrAliases.map((idOrAlias) => {
    const resolved = resolveContractId(idOrAlias, config);
    if (!isValidContractId(resolved)) {
      throw new Error(
        `--contract "${idOrAlias}" is not a valid contract ID or a known alias`
      );
    }
    return resolved;
  });
}

/**
 * Parse a CLI numeric flag as a positive integer.
 * Throws a descriptive error (naming the flag) for anything that isn't one.
 *
 * The whole string has to be digits. parseInt would stop at the first
 * character it can't read and hand back the prefix, which turns a typo
 * into a plausible-looking wrong number instead of an error: "10e3" means
 * 10 rather than 10000, and "1,000" means 1 — a one-millisecond poll
 * against a public RPC endpoint. The original failure this guarded was
 * milder, a non-numeric value becoming NaN and setTimeout(fn, NaN) firing
 * almost immediately.
 */
export function parsePositiveInt(raw: string, flagName: string): number {
  const trimmed = raw.trim();
  const value = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${flagName} must be a positive integer, got "${raw}"`);
  }
  return value;
}

/**
 * Resolve --interval into the value passed to ContractMonitor.watch(),
 * falling back to sdev.config.json's pollingIntervalMs when --interval
 * isn't passed. Returns undefined when neither is set, so core's adaptive
 * polling (calibrated from real ledger close cadence) is used instead of a
 * fixed interval. A Commander default value for --interval here would
 * defeat that — it would make pollingIntervalMs always defined, so it
 * would always win and the calibration path in
 * ContractMonitor.resolvePollingIntervalMs() would never run.
 */
export function resolvePollingInterval(
  cliValue: string | undefined,
  configValue: number | undefined
): number | undefined {
  if (cliValue !== undefined) {
    return parsePositiveInt(cliValue, "--interval");
  }
  if (configValue !== undefined) {
    // Integer, not just finite, so this agrees with validateConfig() about
    // whether the same sdev.config.json is valid.
    if (!Number.isSafeInteger(configValue) || configValue <= 0) {
      throw new Error(
        `sdev.config.json's pollingIntervalMs must be a positive integer, got ${configValue}`
      );
    }
    return configValue;
  }
  return undefined;
}

/**
 * Watch Soroban contracts for real-time events.
 * Runs indefinitely until Ctrl+C. Prints decoded events to stdout.
 *
 * @example
 * ```bash
 * sdev monitor --network testnet --contract CXXXXX --filter transfer
 * ```
 */
export function registerMonitor(program: Command): void {
  program
    .command("monitor")
    .description("Watch Soroban contracts for events in real-time")
    .option("--contract <ids...>", "Contract IDs to watch (space-separated)")
    .option("--filter <events...>", "Filter by event name(s) (matches first topic, space-separated)")
    .option(
      "--interval <ms>",
      "Polling interval in milliseconds (default: adaptive, calibrated from real ledger close cadence)"
    )
    .option("--network <network>", "Network: mainnet | testnet | futurenet | local")
    .option("--rpc-url <url>", "Custom RPC endpoint (overrides --network)")
    .option("--start-ledger <ledger>", "Start from this ledger sequence number")
    .option("--json", "Output one JSON object per event instead of a formatted line")
    .addHelpText(
      "after",
      `
Examples:
  $ sdev monitor --network testnet --contract CCIHBZTH725SORDJYCH74HKP7GSSC52S6JT3BNH2JEQDLAKY5UXUSXST --filter transfer
`
    )
    .action(async (opts) => {
      try {
        const config = loadConfig();
        const network = opts.network ?? config.network ?? "testnet";
        const networkConfig = resolveNetworkConfig(network, opts.rpcUrl, config.rpcHeaders);
        const contractIds = resolveAndValidateContractIds(
          opts.contract ?? config.contracts ?? [],
          config
        );
        const pollingIntervalMs = resolvePollingInterval(opts.interval, config.pollingIntervalMs);

        const monitor = new ContractMonitor(networkConfig);

        monitor
          .watch({
            contractIds,
            eventFilter: opts.filter,
            pollingIntervalMs,
            startLedger: opts.startLedger
              ? parsePositiveInt(opts.startLedger, "--start-ledger")
              : undefined,
          })
          .on("event", (event) => (opts.json ? printEventJson(event) : printEvent(event)))
          .on("error", (err) => printError(err.message));

        const intervalLabel =
          pollingIntervalMs !== undefined ? `${pollingIntervalMs}ms` : "adaptive";
        process.stderr.write(
          formatWatchBanner(contractIds, network, intervalLabel, opts.filter) + "\n\n"
        );

        await monitor.start();

        // Graceful shutdown on Ctrl+C (SIGINT) or a container/orchestrator
        // stopping the process (SIGTERM) — Docker/Kubernetes send SIGTERM
        // on shutdown, not SIGINT, so only handling SIGINT meant sdev
        // monitor running in a container got killed without this cleanup.
        const shutdown = (): void => {
          monitor.stop();
          process.stderr.write("\nStopped.\n");
          process.exit(0);
        };
        process.on("SIGINT", shutdown);
        process.on("SIGTERM", shutdown);

        // Keep process alive
        await new Promise(() => {});
      } catch (err) {
        printError(extractErrorMessage(err));
        // exitCode, not exit(): unlike the SIGINT/SIGTERM shutdown()
        // handler above, nothing here keeps the event loop alive (the
        // keep-alive promise and signal handlers are only registered
        // *after* monitor.start() succeeds), so there's no need for exit()
        // to force termination — and exitCode avoids the write-truncation
        // risk the same way it does in the other commands.
        process.exitCode = 1;
      }
    });
}
