#109 tests: add a test confirming monitor's --filter accepts a single string as well as multiple
Repo Avatar
Raveu-lab/soroban-devkit-cli
Confirm the CLI's --filter flag works correctly whether given one event name or several (array form), matching core's documented string | string[] support.

Task: Add the missing test if absent.

Acceptance criteria:

Both single and multiple filter values work correctly end to end.
Complexity: Trivial (100 points)