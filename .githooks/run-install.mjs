// Entry point for the `prepare` script. Calls installHooks() unconditionally,
// for the same reason as run-gitleaks.mjs.
import { installHooks } from "./install.mjs";

installHooks();
