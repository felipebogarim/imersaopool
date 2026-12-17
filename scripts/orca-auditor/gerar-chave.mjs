#!/usr/bin/env node
// Gera o par Ed25519 do canal de auditoria. A chave privada fica só na VPS
// (~/.config/poolflux/orca-auditoria.key, 600); a pública (não secreta) vai para o código do app
// em src/lib/orca-auditoria.ts. Uso: node scripts/orca-auditor/gerar-chave.mjs [--renovar]
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const destino = join(homedir(), ".config/poolflux/orca-auditoria.key");
if (existsSync(destino) && !process.argv.includes("--renovar")) {
  console.error(
    `Já existe ${destino}. Use --renovar para trocar (e atualize a chave pública no app).`,
  );
  process.exit(1);
}
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
mkdirSync(join(homedir(), ".config/poolflux"), { recursive: true, mode: 0o700 });
writeFileSync(destino, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
const raw = publicKey.export({ type: "spki", format: "der" }).subarray(-32);
console.log(`chave privada: ${destino}`);
console.log(`chave pública (ORCA_AUDITORIA_CHAVE_PUBLICA): ${raw.toString("base64")}`);
