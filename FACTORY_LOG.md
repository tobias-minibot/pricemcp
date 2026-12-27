# Factory log

## p01 — Clear the dependency audit failures in CI

CI verify was failing on known high and critical advisories in the production dependency tree, including cross-spawn, domutils, and parse5. Those packages are now on patched releases, and the existing HTML parser still extracts the same Apple product evidence. Typecheck and the automated tests continue to pass, so the verify audit gate can succeed again.
