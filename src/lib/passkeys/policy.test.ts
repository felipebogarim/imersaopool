import { describe, expect, it } from "vitest";
import {
  assertVerifiedUser,
  canUsePasskey,
  isAllowedPasskeyOrigin,
  normalizePasskeyEmail,
  resolvePasskeyConfig,
  sanitizeFriendlyName,
} from "./policy";

describe("passkeys / política", () => {
  it("aceita só origins exatas da allowlist", () => {
    const origins = ["https://poolflux.app"];
    expect(isAllowedPasskeyOrigin("https://poolflux.app", origins)).toBe(true);
    expect(isAllowedPasskeyOrigin("https://preview.poolflux.app", origins)).toBe(false);
    expect(isAllowedPasskeyOrigin("https://poolflux.app.attacker.test", origins)).toBe(false);
    expect(isAllowedPasskeyOrigin(null, origins)).toBe(false);
  });

  it("mantém as origins oficiais e só soma as extras configuradas", () => {
    const cfg = resolvePasskeyConfig({
      rpId: "localhost",
      allowedOrigins: " http://localhost:3000 ,https://poolflux.app",
    });
    expect(cfg.rpID).toBe("localhost");
    expect(cfg.origins).toEqual([
      "https://poolflux.app",
      "https://www.poolflux.app",
      "http://localhost:3000",
    ]);
    expect(resolvePasskeyConfig({}).rpID).toBe("poolflux.app");
  });

  it("libera só conta ativa ou representante vinculado, nunca banida", () => {
    const now = Date.parse("2026-12-08T12:00:00Z");
    expect(canUsePasskey(null, now)).toBe(false);
    expect(
      canUsePasskey({ profileStatus: "ativo", isRepresentative: false, bannedUntil: null }, now),
    ).toBe(true);
    expect(
      canUsePasskey({ profileStatus: "inativo", isRepresentative: false, bannedUntil: null }, now),
    ).toBe(false);
    expect(
      canUsePasskey({ profileStatus: null, isRepresentative: true, bannedUntil: null }, now),
    ).toBe(true);
    expect(
      canUsePasskey(
        { profileStatus: "ativo", isRepresentative: false, bannedUntil: "2027-01-01T00:00:00Z" },
        now,
      ),
    ).toBe(false);
    expect(
      canUsePasskey(
        { profileStatus: "ativo", isRepresentative: false, bannedUntil: "2026-01-01T00:00:00Z" },
        now,
      ),
    ).toBe(true);
  });

  it("exige verificação local do usuário", () => {
    expect(() => assertVerifiedUser(true, false)).toThrow();
    expect(() => assertVerifiedUser(false, true)).toThrow();
    expect(() => assertVerifiedUser(true, true)).not.toThrow();
  });

  it("normaliza e-mail e nome do dispositivo", () => {
    expect(normalizePasskeyEmail("  Ana@X.COM ")).toBe("ana@x.com");
    expect(normalizePasskeyEmail(42)).toBe("");
    expect(sanitizeFriendlyName("  " + "a".repeat(100))).toHaveLength(80);
  });
});
