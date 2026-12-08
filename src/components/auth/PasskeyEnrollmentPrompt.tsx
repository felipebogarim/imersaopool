// Modal pós-login que oferece ativar o acesso por biometria (portado do GRO Hub).
import { useEffect, useState } from "react";
import { Fingerprint } from "lucide-react";
import { startRegistration } from "@simplewebauthn/browser";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import {
  clearPasskeyDeviceLinked,
  clearPasswordLoginInSession,
  detectPasskeyDeviceName,
  dismissPasskeyPrompt,
  hasPasswordLoginInSession,
  isPasskeyDeviceLinked,
  isPasskeyPromptDismissed,
  isPlatformBiometryAvailable,
  markPasskeyDeviceLinked,
  passkeyRequest,
  shouldOfferBiometryEnrollment,
  translateWebAuthnError,
  type PasskeyRecord,
} from "@/lib/passkeys/client";

export function PasskeyEnrollmentPrompt() {
  const [session, setSession] = useState<{ id: string; email: string | null } | null>(null);
  const userId = session?.id;
  const userEmail = session?.email ?? null;
  const [open, setOpen] = useState(false);
  const [activating, setActivating] = useState(false);
  const [inlineError, setInlineError] = useState("");

  useEffect(() => {
    const read = (s: { user: { id: string; email?: string | null } } | null) =>
      setSession(s ? { id: s.user.id, email: s.user.email ?? null } : null);
    void supabase.auth.getSession().then(({ data }) => read(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => read(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) {
      setOpen(false);
      return;
    }
    if (isPasskeyPromptDismissed(userId)) {
      setOpen(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      const available = await isPlatformBiometryAvailable();
      if (cancelled || !available) return;

      let activePasskeyCount = 0;
      try {
        const result = await passkeyRequest<{ passkeys: PasskeyRecord[] }>({ action: "list" });
        activePasskeyCount = (result.passkeys ?? []).filter((item) => !item.revoked_at).length;
      } catch {
        // Não bloqueia o acesso se a listagem falhar; só oferece se ainda não vinculado localmente.
        if (!hasPasswordLoginInSession(userId)) return;
      }
      if (cancelled) return;

      if (activePasskeyCount === 0 && isPasskeyDeviceLinked(userId)) {
        clearPasskeyDeviceLinked(userId);
      }

      const offer = shouldOfferBiometryEnrollment({
        linkedOnDevice: isPasskeyDeviceLinked(userId),
        dismissedOnDevice: isPasskeyPromptDismissed(userId),
        passwordLoginInSession: hasPasswordLoginInSession(userId),
        activePasskeyCount,
      });
      if (offer) {
        setInlineError("");
        setOpen(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!userId) return null;

  const dismiss = () => {
    if (activating) return;
    dismissPasskeyPrompt(userId);
    clearPasswordLoginInSession(userId);
    setOpen(false);
  };

  const activate = async () => {
    setActivating(true);
    setInlineError("");
    try {
      const friendlyName = detectPasskeyDeviceName();
      const { options, flowId } = await passkeyRequest<{
        options: Parameters<typeof startRegistration>[0]["optionsJSON"];
        flowId: string;
      }>({ action: "registration-options" });
      const response = await startRegistration({ optionsJSON: options });
      const verified = await passkeyRequest<{ ok?: boolean; id?: string }>({
        action: "registration-verify",
        flowId,
        response,
        friendlyName,
      });
      if (!verified?.ok || !verified?.id) {
        throw new Error("Não foi possível confirmar o registro da chave no servidor.");
      }
      markPasskeyDeviceLinked(userId, userEmail);
      clearPasswordLoginInSession(userId);
      setOpen(false);
      toast.success(
        "Acesso por biometria ativado! Nos próximos logins, você poderá entrar sem digitar a senha.",
      );
    } catch (error) {
      const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
      if (name === "InvalidStateError") {
        try {
          const list = await passkeyRequest<{ passkeys: PasskeyRecord[] }>({ action: "list" });
          const hasActive = (list.passkeys ?? []).some((item) => !item.revoked_at);
          if (hasActive) {
            markPasskeyDeviceLinked(userId, userEmail);
            clearPasswordLoginInSession(userId);
            setOpen(false);
            toast.info("Este dispositivo já possui uma chave biométrica ativa para sua conta.");
            return;
          }
        } catch {
          // Segue para exibir mensagem amigável
        }
      }
      setInlineError(translateWebAuthnError(error, "register"));
    } finally {
      setActivating(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) dismiss();
      }}
    >
      <DialogContent className="z-[70] sm:max-w-md">
        <DialogHeader>
          <div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Fingerprint className="size-6" aria-hidden="true" />
          </div>
          <DialogTitle>Deseja ativar o acesso por biometria nos próximos logins?</DialogTitle>
          <DialogDescription>
            Aproveite a biometria ou bloqueio seguro já configurado neste dispositivo para entrar
            nos próximos acessos sem digitar a senha. Nenhuma informação biométrica sai do seu
            aparelho.
          </DialogDescription>
        </DialogHeader>
        {inlineError && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            {inlineError}
          </p>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={dismiss} disabled={activating}>
            Agora não
          </Button>
          <Button type="button" onClick={() => void activate()} disabled={activating}>
            {activating ? "Confirmando no dispositivo…" : "Ativar biometria"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
