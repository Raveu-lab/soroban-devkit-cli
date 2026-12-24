import { Command } from "commander";
import { EventDecoder, ContractEvent } from "@soroban-devkit/core";
import { printError, extractErrorMessage } from "../utils/format";

/**
 * Decode a raw base64 XDR event blob into human-readable JSON.
 * Reads from --data flag or stdin pipe.
 *
 * @example
 * ```bash
 * sdev decode --data "AAAAB..."
 * echo "AAAAB..." | sdev decode
 * ```
 */
/**
 * Decode a base64 XDR data field (and optional topic fields) into plain
 * JavaScript values. Pure — no I/O — so it's testable without a CLI process.
 */
export function buildDecodedOutput(
  data: string,
  topics: string[] = []
): { decodedTopics: unknown[]; decodedData: unknown } {
  const event: ContractEvent = {
    ledger: 0,
    ledgerClosedAt: "",
    contractId: "",
    id: "",
    type: "contract",
    topics,
    data: data.trim(),
  };

  const decoder = new EventDecoder();
  const decoded = decoder.decode(event);

  return { decodedTopics: decoded.decodedTopics ?? [], decodedData: decoded.decodedData };
}

export function registerDecode(program: Command): void {
  program
    .command("decode")
    .description("Decode a raw base64 XDR contract event into human-readable JSON")
    .option("--data <base64>", "Base64 XDR data field to decode")
    .option("--topics <base64...>", "Base64 XDR topic fields to decode (space-separated)")
    .option("--pretty", "Pretty-print the output JSON with indentation")
    .addHelpText(
      "after",
      `
Examples:
  $ sdev decode --data "AAAAAAAAAAE="
  $ echo "AAAAAAAAAAE=" | sdev decode
`
    )
    .action(async (opts) => {
      try {
        let data = opts.data ?? "";

        // Support piped input if --data not provided
        if (!data && !process.stdin.isTTY) {
          data = await readStdin();
        }

        if (!data) {
          printError("Provide --data or pipe a base64 XDR string via stdin");
          // exitCode, not exit(): exit() terminates immediately, so this
          // used to rely on the process dying before the code below could
          // run on empty data — exitCode doesn't stop execution on its
          // own, so this now needs its own explicit return.
          process.exitCode = 1;
          return;
        }

        const output = buildDecodedOutput(data, opts.topics ?? []);

        const json = opts.pretty ? JSON.stringify(output, null, 2) : JSON.stringify(output);
        process.stdout.write(json + "\n");
      } catch (err) {
        printError(extractErrorMessage(err));
        process.exitCode = 1;
      }
    });
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => resolve(data.trim()));
  });
}
