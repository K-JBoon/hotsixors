import { spawn } from "node:child_process";
import { bundleClient } from "./lib/bundle.ts";

await bundleClient({ watch: true });

const zola = spawn("zola", ["--root", "site", "serve", "--debounce", "3000"], { stdio: "inherit" });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => zola.kill(signal));
}
zola.on("exit", (code) => process.exit(code ?? 0));
