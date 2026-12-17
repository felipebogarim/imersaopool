#!/usr/bin/env python3
"""Gera a credencial do papel orca_auditor (somente leitura). Rodar só com autorização explícita.

- A senha é gerada e guardada só na VPS: ~/.config/poolflux/orca-auditor.pgpass (600).
- O SQL de criação (01_criar_papel.sql) sai em ~/.local/state/poolflux/orca-auditor/ (700/600)
  com o verificador SCRAM-SHA-256, nunca com a senha. Nada é impresso além dos caminhos.
"""
import base64, hashlib, hmac, os, secrets, sys
from pathlib import Path

REF = "hfcvrcjbzivuzfdpmzqc"
HOST, PORTA, BANCO, PAPEL = f"db.{REF}.supabase.co", 5432, "postgres", "orca_auditor"
PGPASS = Path.home() / ".config/poolflux/orca-auditor.pgpass"
SAIDA = Path.home() / ".local/state/poolflux/orca-auditor"
MODELO = Path(__file__).with_name("01_criar_papel.sql.modelo")


def scram(senha: str, iteracoes: int = 4096) -> str:
    sal = secrets.token_bytes(16)
    salgada = hashlib.pbkdf2_hmac("sha256", senha.encode(), sal, iteracoes)
    cliente = hmac.new(salgada, b"Client Key", "sha256").digest()
    servidor = hmac.new(salgada, b"Server Key", "sha256").digest()
    b = lambda x: base64.b64encode(x).decode()
    return f"SCRAM-SHA-256${iteracoes}:{b(sal)}${b(hashlib.sha256(cliente).digest())}:{b(servidor)}"


def main() -> None:
    if PGPASS.exists() and "--renovar" not in sys.argv:
        sys.exit(f"Já existe {PGPASS}. Use --renovar para trocar a senha.")
    senha = secrets.token_urlsafe(32)
    PGPASS.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    SAIDA.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(PGPASS, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(f"{HOST}:{PORTA}:{BANCO}:{PAPEL}:{senha}\n")
    sql = MODELO.read_text().replace("__SCRAM__", scram(senha))
    destino = SAIDA / "01_criar_papel.sql"
    fd = os.open(destino, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(sql)
    print(f"credencial: {PGPASS}\nSQL para aplicar no Lovable: {destino}")


if __name__ == "__main__":
    main()
