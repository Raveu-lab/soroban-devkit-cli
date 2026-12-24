import * as fs from "fs";
import * as path from "path";
import { Command } from "commander";
import { isValidContractId } from "@soroban-devkit/core";
import { parseConfig, validateConfig, addAlias, CONFIG_FILE, SdevConfig } from "../utils/config";
import { printSuccess, printError } from "../utils/format";

/**
 * Build the multi-line error report for `sdev config validate`.
 * Public so it can be tested in isolation.
 */
export function formatValidationResult(errors: string[]): string {
  return errors.map((e) => `  - ${e}`).join("\n");
}

/**
 * Build the content `sdev config init` writes to a fresh sdev.config.json.
 * Public so it can be tested in isolation, without touching the filesystem.
 *
 * Deliberately minimal — just `network: "testnet"` — rather than a full
 * scaffold with every documented field pre-filled. A placeholder contract
 * ID or alias would fail `isValidContractId`'s real strkey check the
 * moment someone ran `config validate` against their own untouched
 * scaffold, which is a worse first impression than an honest, small,
 * already-valid starting point.
 */
export function buildDefaultConfigContent(): string {
  const defaultConfig: SdevConfig = { network: "testnet" };
  return JSON.stringify(defaultConfig, null, 2) + "\n";
}

/**
 * Validate sdev.config.json's shape and report any errors.
 *
 * @example
 * ```bash
 * sdev config validate
 * ```
 */
export function registerConfig(program: Command): void {
  const config = program.command("config").description("Create, edit, and validate sdev.config.json");

  config
    .command("init")
    .description("Write a starter sdev.config.json in the current directory")
    .option("--force", "Overwrite an existing sdev.config.json", false)
    .action((opts) => {
      const configPath = path.resolve(process.cwd(), CONFIG_FILE);
      if (fs.existsSync(configPath) && !opts.force) {
        printError(`${CONFIG_FILE} already exists — pass --force to overwrite it`);
        process.exitCode = 1;
        return;
      }

      fs.writeFileSync(configPath, buildDefaultConfigContent());
      printSuccess(`Wrote ${CONFIG_FILE}`);
    });

  config
    .command("add-alias <name> <contractId>")
    .description("Add or update one contract alias in sdev.config.json")
    .action((name: string, contractId: string) => {
      if (!isValidContractId(contractId)) {
        printError(`"${contractId}" is not a valid contract ID`);
        process.exitCode = 1;
        return;
      }

      const configPath = path.resolve(process.cwd(), CONFIG_FILE);
      let existing: SdevConfig = {};
      if (fs.existsSync(configPath)) {
        // Not loadConfig(): that would silently treat a malformed file as
        // empty and happily overwrite it with just the new alias, erasing
        // whatever the user actually had — the same reasoning as
        // `validate`'s own choice of parseConfig over loadConfig.
        const parsed = parseConfig(fs.readFileSync(configPath, "utf-8"));
        if ("error" in parsed) {
          printError(`${parsed.error} — fix it first, or run "sdev config init --force" to start over`);
          process.exitCode = 1;
          return;
        }
        existing = parsed.config;
      }

      const updated = addAlias(existing, name, contractId);
      fs.writeFileSync(configPath, JSON.stringify(updated, null, 2) + "\n");
      printSuccess(`Added alias "${name}" -> ${contractId}`);
    });

  config
    .command("path")
    .description("Print the resolved sdev.config.json path loadConfig() would use")
    .action(() => {
      process.stdout.write(path.resolve(process.cwd(), CONFIG_FILE) + "\n");
    });

  config
    .command("validate")
    .description("Validate sdev.config.json's shape and report any errors")
    .action(() => {
      const configPath = path.resolve(process.cwd(), CONFIG_FILE);
      if (!fs.existsSync(configPath)) {
        printSuccess(`No ${CONFIG_FILE} found — nothing to validate.`);
        return;
      }

      // Not loadConfig(): that swallows a malformed/non-object file into an
      // empty config, which would make this command report it as valid.
      const parsed = parseConfig(fs.readFileSync(configPath, "utf-8"));
      if ("error" in parsed) {
        printError(parsed.error);
        // exitCode, not exit(): exit()'s `never` return type was also
        // doing double duty narrowing `parsed` to { config } below — this
        // needs its own explicit return to get the same narrowing (and to
        // actually stop here, since exitCode alone doesn't).
        process.exitCode = 1;
        return;
      }
      const errors = validateConfig(parsed.config);

      if (errors.length === 0) {
        printSuccess(`${CONFIG_FILE} is valid`);
        return;
      }

      printError(`${CONFIG_FILE} has ${errors.length} error(s):`);
      process.stderr.write(formatValidationResult(errors) + "\n");
      // exitCode, not exit(): see simulate.ts's comment — a long enough
      // error list (one per bad alias/contract ID) is unbounded the same
      // way --json output is.
      process.exitCode = 1;
    });
}
