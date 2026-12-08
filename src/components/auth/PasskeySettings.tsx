// Gestão dos dispositivos com acesso por biometria (portado do GRO Hub).
import { useEffect, useState } from "react";
import { Fingerprint, KeyRound, Pencil, ShieldCheck, Trash2 } from "lucide-react";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  clearLastPasskeyEmail,
  clearPasskeyDeviceLinked,
  clearPasswordLoginInSession,
  detectPasskeyDeviceName,
  markPasskeyDeviceLinked,
  passkeyRequest,
  translateWebAuthnError,
  type PasskeyRecord,
} from "@/lib/passkeys/client";

function dateLabel(value: string | null) {
  if (!value) return "Ainda não utilizada";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );
}

export function PasskeySettings() {
  const [session, setSession] = useState<{ user: { id: string; email?: string | null } } | null>(
    null,
  );
  const [supported, setSupported] = useState<boolean | null>(null);
  const [passkeys, setPasskeys] = useState<PasskeyRecord[]>([]);
  const [name, setName] = useState(() => detectPasskeyDeviceName());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const result = await passkeyRequest<{ passkeys: PasskeyRecord[] }>({ action: "list" });
      setPasskeys(result.passkeys ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível listar os acessos.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setSupported(browserSupportsWebAuthn());
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    void load();
  }, []);

  async function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supported) return;
    const friendlyName = name.trim() || detectPasskeyDeviceName();
    setSaving(true);
    try {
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
      if (session?.user.id) {
        markPasskeyDeviceLinked(session.user.id, session.user.email);
        clearPasswordLoginInSession(session.user.id);
      }
      setName(detectPasskeyDeviceName());
      toast.success("Biometria deste dispositivo habilitada.");
      await load();
    } catch (error) {
      toast.error(translateWebAuthnError(error, "register"));
    } finally {
      setSaving(false);
    }
  }

  async function rename(item: PasskeyRecord) {
    const friendlyName = window.prompt("Nome deste dispositivo", item.friendly_name)?.trim();
    if (!friendlyName || friendlyName === item.friendly_name) return;
    try {
      await passkeyRequest({ action: "rename", id: item.id, friendlyName });
      toast.success("Nome atualizado.");
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível renomear o dispositivo.",
      );
    }
  }

  async function revoke(item: PasskeyRecord) {
    if (!window.confirm(`Remover o acesso deste dispositivo: ${item.friendly_name}?`)) return;
    try {
      await passkeyRequest({ action: "revoke", id: item.id });
      const remainingActive = passkeys.filter((p) => p.id !== item.id && !p.revoked_at).length;
      if (session?.user.id && remainingActive === 0) {
        clearPasskeyDeviceLinked(session.user.id);
        clearLastPasskeyEmail();
      }
      toast.success("Acesso removido.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível remover o acesso.");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Fingerprint className="size-4" /> Acesso com biometria
        </CardTitle>
        <CardDescription>
          Use a biometria já configurada no seu dispositivo (Face ID, digital, Windows Hello) para
          entrar no PoolFlux com seu e-mail, sem digitar a senha.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {supported === false ? (
          <p className="text-sm text-muted-foreground">
            Este navegador ou dispositivo não oferece esse método. Você pode continuar usando sua
            senha.
          </p>
        ) : (
          <>
            <form onSubmit={register} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Label htmlFor="passkey-name">Nome do dispositivo</Label>
                <Input
                  id="passkey-name"
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: iPhone pessoal ou Windows Hello"
                />
              </div>
              <Button
                type="submit"
                disabled={saving || !name.trim() || supported !== true}
                className="gap-2"
              >
                <ShieldCheck className="size-4" />{" "}
                {saving ? "Confirmando no dispositivo…" : "Ativar neste dispositivo"}
              </Button>
            </form>
            {supported === null && (
              <p className="mt-2 text-xs text-muted-foreground">
                Verificando suporte do navegador…
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              O dispositivo pode pedir biometria, PIN ou código local. Esses dados ficam no próprio
              dispositivo.
            </p>
          </>
        )}
        <div className="mt-5 border-t border-border pt-3">
          <h4 className="mb-2 text-sm font-semibold">Dispositivos cadastrados</h4>
          {loading ? (
            <p className="text-sm text-muted-foreground">Carregando…</p>
          ) : passkeys.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum acesso com passkey cadastrado.</p>
          ) : (
            <ul className="divide-y divide-border">
              {passkeys.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                  <KeyRound className="size-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-sm">
                      {item.friendly_name}
                      {item.revoked_at ? " · removida" : ""}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Criada em {dateLabel(item.created_at)} · Último uso:{" "}
                      {dateLabel(item.last_used_at)}
                    </div>
                  </div>
                  {!item.revoked_at && (
                    <div className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Renomear ${item.friendly_name}`}
                        onClick={() => void rename(item)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Remover ${item.friendly_name}`}
                        onClick={() => void revoke(item)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
