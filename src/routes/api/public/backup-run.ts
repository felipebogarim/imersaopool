import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/backup-run")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyApiKey, getAdmin, logHistorico, APP_TABLES, buildStorageManifest } =
          await import("@/lib/backup-shared.server");
        const unauth = await verifyApiKey(request);
        if (unauth) return unauth;

        const body = (await request.json().catch(() => ({}))) as {
          tipo?: "json" | "completo" | "arquivos";
          origem?: "manual" | "auto";
          iniciado_por?: string;
        };
        const tipo = body.tipo ?? "json";
        const origem = body.origem ?? "manual";
        if (!["json", "completo", "arquivos"].includes(tipo)) {
          return Response.json({ error: "tipo inválido" }, { status: 400 });
        }

        const admin = getAdmin();
        if (origem === "auto") {
          const { data: config, error } = await admin.from("backup_config")
            .select("auto_backup,frequencia").limit(1).maybeSingle();
          if (error || !config) {
            return Response.json({ error: "Configuração do backup automático indisponível." }, { status: 503 });
          }
          const now = new Date();
          const scheduledDay = config.frequencia === "diaria" ||
            (config.frequencia === "semanal" && now.getUTCDay() === 1) ||
            (config.frequencia === "mensal" && now.getUTCDate() === 1);
          if (!config.auto_backup || !scheduledDay) return Response.json({ skipped: true });
        }
        const { data: job, error: jobErr } = await admin
          .from("backup_jobs")
          .insert({ tipo, status: "executando", origem, iniciado_por: body.iniciado_por ?? null })
          .select("id")
          .single();
        if (jobErr || !job) {
          return Response.json({ error: jobErr?.message ?? "job insert failed" }, { status: 500 });
        }
        const jobId = job.id as string;

        try {
          let totalBytes = 0;
          let storagePath = "";
          const payloadRoot: Record<string, unknown> = { generated_at: new Date().toISOString(), tipo };

          if (tipo === "json" || tipo === "completo") {
            const dump: Record<string, unknown[]> = {};
            for (const t of APP_TABLES) {
              const rows: unknown[] = [];
              while (true) {
                let query = admin.from(t).select("*");
                query = t === "roteiro_perfis"
                  ? query.order("roteiro_id").order("perfil")
                  : query.order("id");
                const { data, error } = await query.range(rows.length, rows.length + 499);
                if (error) throw new Error(`Exportação de ${t}: ${error.message}`);
                if (!data?.length) break;
                rows.push(...data);
              }
              dump[t] = rows;
            }
            payloadRoot.tables = dump;
          }

          if (tipo === "completo" || tipo === "arquivos") {
            const manifest = await buildStorageManifest(admin);
            payloadRoot.storage_manifest = manifest;
          }

          const payload = JSON.stringify(payloadRoot);
          const bytes = new TextEncoder().encode(payload);
          const path =
            tipo === "json"
              ? `json/${jobId}.json`
              : tipo === "completo"
                ? `completo/${jobId}/backup.json`
                : `arquivos/${jobId}/manifest.json`;
          const { error: upErr } = await admin.storage
            .from("backups")
            .upload(path, bytes, { contentType: "application/json", upsert: true });
          if (upErr) throw new Error(`upload: ${upErr.message}`);
          totalBytes += bytes.byteLength;
          storagePath = path;

          const { error: finishError } = await admin
            .from("backup_jobs")
            .update({
              status: "ok",
              tamanho_bytes: totalBytes,
              storage_path: storagePath,
              concluido_em: new Date().toISOString(),
            })
            .eq("id", jobId);

          if (finishError) throw new Error(finishError.message);
          await logHistorico(admin, {
            operacao: `Backup ${tipo} criado`,
            resultado: "ok",
            detalhe: `${(totalBytes / (1024 * 1024)).toFixed(2)} MB`,
            job_id: jobId,
            usuario_label: origem === "auto" ? "Agendador" : "Manual",
          });

          return Response.json({ job_id: jobId, bytes: totalBytes, storage_path: storagePath });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          await admin
            .from("backup_jobs")
            .update({ status: "erro", erro: msg, concluido_em: new Date().toISOString() })
            .eq("id", jobId);
          await logHistorico(admin, {
            operacao: `Backup ${tipo} falhou`,
            resultado: "critico",
            detalhe: msg,
            job_id: jobId,
          });
          return Response.json({ error: msg, job_id: jobId }, { status: 500 });
        }
      },
    },
  },
});
