// Entry point for .githooks/pre-commit. It calls main() unconditionally: a
// module guard comparing import.meta.url with process.argv[1] would skip the
// scan when the repo is reached through a symlink, junction or subst drive.
import { main } from "./gitleaks-staged.mjs";

main();
