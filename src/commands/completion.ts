import { Command } from "commander";
import { getCompletionScript, SUPPORTED_SHELLS } from "../utils/completion";
import { printError, extractErrorMessage } from "../utils/format";

/**
 * Print a shell completion script to stdout, for the caller to install.
 *
 * @example
 * ```bash
 * sdev completion bash > /etc/bash_completion.d/sdev
 * sdev completion zsh > "${fpath[1]}/_sdev"
 * sdev completion fish > ~/.config/fish/completions/sdev.fish
 * ```
 */
export function registerCompletion(program: Command): void {
  program
    .command("completion")
    .description(`Print a shell completion script (${SUPPORTED_SHELLS.join(", ")})`)
    .argument("[shell]", `Shell to generate a completion script for (${SUPPORTED_SHELLS.join(", ")})`)
    .option("--list", "List the supported shells")
    .addHelpText(
      "after",
      `
Examples:
  $ sdev completion bash > /etc/bash_completion.d/sdev
  $ sdev completion zsh > "\${fpath[1]}/_sdev"
  $ sdev completion fish > ~/.config/fish/completions/sdev.fish
`
    )
    .action((shell: string | undefined, options: { list?: boolean }) => {
      if (options.list) {
        process.stdout.write(SUPPORTED_SHELLS.join("\n") + "\n");
        return;
      }
      if (!shell) {
        printError(`Missing required argument 'shell'. Supported: ${SUPPORTED_SHELLS.join(", ")}`);
        process.exitCode = 1;
        return;
      }
      try {
        process.stdout.write(getCompletionScript(shell));
      } catch (err) {
        printError(extractErrorMessage(err));
        process.exitCode = 1;
      }
    });
}
