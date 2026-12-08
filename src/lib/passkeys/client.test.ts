import { describe, expect, it } from "vitest";
import {
  detectPasskeyDeviceName,
  shouldOfferBiometryEnrollment,
  translateWebAuthnError,
} from "./client";

describe("auth passkey helpers", () => {
  it("translates WebAuthn cancellation and duplicate-device errors into clear Portuguese", () => {
    const cancelled = Object.assign(new Error("The operation timed out."), {
      name: "NotAllowedError",
    });
    expect(translateWebAuthnError(cancelled, "login")).toContain("Nenhuma chave biométrica");
    expect(translateWebAuthnError(cancelled, "register")).toContain("cancelada");

    const duplicate = Object.assign(new Error("Already registered"), {
      name: "InvalidStateError",
    });
    expect(translateWebAuthnError(duplicate, "register")).toContain("já está habilitado");

    expect(translateWebAuthnError(new Error("Erro do servidor"), "login")).toBe("Erro do servidor");
  });

  it("returns a bounded fallback device label", () => {
    const label = detectPasskeyDeviceName();
    expect(label.length).toBeGreaterThan(0);
    expect(label.length).toBeLessThanOrEqual(80);
  });

  it("decides accurately when the post-login biometry modal must be shown", () => {
    expect(
      shouldOfferBiometryEnrollment({
        linkedOnDevice: false,
        dismissedOnDevice: false,
        passwordLoginInSession: true,
        activePasskeyCount: 0,
      }),
    ).toBe(true);

    expect(
      shouldOfferBiometryEnrollment({
        linkedOnDevice: true,
        dismissedOnDevice: false,
        passwordLoginInSession: false,
        activePasskeyCount: 0,
      }),
    ).toBe(true);

    expect(
      shouldOfferBiometryEnrollment({
        linkedOnDevice: false,
        dismissedOnDevice: true,
        passwordLoginInSession: true,
        activePasskeyCount: 0,
      }),
    ).toBe(false);

    expect(
      shouldOfferBiometryEnrollment({
        linkedOnDevice: true,
        dismissedOnDevice: false,
        passwordLoginInSession: false,
        activePasskeyCount: 1,
      }),
    ).toBe(false);

    expect(
      shouldOfferBiometryEnrollment({
        linkedOnDevice: false,
        dismissedOnDevice: false,
        passwordLoginInSession: true,
        activePasskeyCount: 1,
      }),
    ).toBe(true);

    expect(
      shouldOfferBiometryEnrollment({
        linkedOnDevice: false,
        dismissedOnDevice: false,
        passwordLoginInSession: false,
        activePasskeyCount: 1,
      }),
    ).toBe(false);
  });
});
