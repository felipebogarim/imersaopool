/**
 * Testes do endpoint público de download de backups.
 *
 * O download é a outra porta por onde metadados/arquivos poderiam vazar entre
 * empresas: ele usa credencial de serviço e, por isso, precisa recusar qualquer
 * chamada sem a chave correta antes de tocar no Storage.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyApiKey } from "./backup-shared.server";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: mocks.getUser },
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        limit: () => query,
        maybeSingle: mocks.maybeSingle,
      };
      return query;
    },
  }),
}));

const KEY = "chave-de-teste";

function req(headers: Record<string, string> = {}, path = "backup-download") {
  return new Request(`https://exemplo.test/api/public/${path}`, {
    method: "POST",
    headers,
  });
}

describe("backup-download: autorização do chamador", () => {
  beforeEach(() => {
    delete process.env.BACKUP_CRON_SECRET;
    mocks.getUser.mockReset();
    mocks.maybeSingle.mockReset();
  });

  it("recusa chamada sem chave", async () => {
    const res = await verifyApiKey(req());
    expect(res?.status).toBe(401);
  });

  it("recusa chave incorreta", async () => {
    const res = await verifyApiKey(req({ apikey: "errada" }));
    expect(res?.status).toBe(401);
  });

  it("recusa quando o servidor não tem chave configurada", async () => {
    delete process.env.BACKUP_CRON_SECRET;
    const res = await verifyApiKey(req({ apikey: "qualquer" }));
    expect(res?.status).toBe(401);
  });

  it("não aceita segredo do cron para baixar arquivos", async () => {
    process.env.BACKUP_CRON_SECRET = KEY;
    expect((await verifyApiKey(req({ apikey: KEY })))?.status).toBe(401);
  });

  it("aceita a sessão validada de um administrador", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "admin-id" } }, error: null });
    mocks.maybeSingle.mockResolvedValue({ data: { role: "admin" }, error: null });
    expect(await verifyApiKey(req({ Authorization: "Bearer token" }))).toBeNull();
    expect(mocks.getUser).toHaveBeenCalledWith("token");
  });

  it("recusa sessão válida sem o papel de administrador", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-id" } }, error: null });
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await verifyApiKey(req({ Authorization: "Bearer token" })))?.status).toBe(403);
  });

  it("recusa token inválido", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: new Error("invalid token") });
    expect((await verifyApiKey(req({ Authorization: "Bearer token" })))?.status).toBe(401);
    expect(mocks.maybeSingle).not.toHaveBeenCalled();
  });

  it("aceita a chave correta (header apikey ou x-api-key)", async () => {
    process.env.BACKUP_CRON_SECRET = KEY;
    expect(await verifyApiKey(req({ apikey: KEY }, "backup-run"))).toBeNull();
    expect(await verifyApiKey(req({ "x-api-key": KEY }, "backup-audit"))).toBeNull();
  });
});
