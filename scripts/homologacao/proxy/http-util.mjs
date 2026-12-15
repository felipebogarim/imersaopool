// Utilitários HTTP do proxy (sem estado).
const LIMITE_CORPO = 1024 * 1024;

export function responderJson(res, status, corpo) {
  const b = Buffer.from(JSON.stringify(corpo));
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": b.length,
  });
  res.end(b);
}

export function lerCorpo(req) {
  return new Promise((ok, falha) => {
    const partes = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total > LIMITE_CORPO) {
        falha(new Error("corpo grande demais"));
        req.destroy();
      } else partes.push(c);
    });
    req.on("end", () => ok(partes.length ? Buffer.concat(partes) : null));
    req.on("error", falha);
  });
}

export function cors(req, res, origensPermitidas) {
  const origem = req.headers.origin;
  if (origem && origensPermitidas.has(origem)) {
    res.setHeader("access-control-allow-origin", origem);
    res.setHeader("vary", "origin");
    res.setHeader(
      "access-control-expose-headers",
      "content-range, content-profile, preference-applied",
    );
  }
}

export const SEM_REFRESH = {
  code: 400,
  error_code: "refresh_token_not_found",
  msg: "Invalid Refresh Token: Refresh Token Not Found",
};
