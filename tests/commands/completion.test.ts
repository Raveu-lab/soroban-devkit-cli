import { Command } from "commander";
import { registerCompletion } from "../../src/commands/completion";
import { getCompletionScript } from "../../src/utils/completion";

describe("sdev completion --help", () => {
  it("shows a real, working usage example for each supported shell", () => {
    const program = new Command();
    registerCompletion(program);
    const completionCmd = program.commands.find((c) => c.name() === "completion")!;
    const help = completionCmd.helpInformation();

    expect(help).toContain("sdev completion bash > /etc/bash_completion.d/sdev");
    expect(help).toContain('sdev completion zsh > "${fpath[1]}/_sdev"');
    expect(help).toContain("sdev completion fish > ~/.config/fish/completions/sdev.fish");

    // Real shell names, not placeholders: each one shown actually works.
    for (const shell of ["bash", "zsh", "fish"]) {
      expect(getCompletionScript(shell).length).toBeGreaterThan(0);
    }
  });
});
