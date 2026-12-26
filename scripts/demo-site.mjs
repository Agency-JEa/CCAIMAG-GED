// Lance le site de démonstration en local (port 3012) avec les réglages de .env.demo.local.
// Ces variables passent avant celles de .env.local.
import { spawn } from "node:child_process";

process.loadEnvFile(".env.demo.local");
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3012"], { stdio: "inherit", env: process.env });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
