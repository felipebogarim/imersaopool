import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { viewerRoleFromRoles, type MetasViewerRole } from "@/lib/performance-metas";
import { sincronizarContextoCacheNewline } from "@/lib/performance-newline-cliente";

export type MetasViewer = {
  role: MetasViewerRole;
  /** Representantes vinculados ao usuário (`representatives.user_id`). */
  repIds: string[];
  /** Identificador isolado do contexto atual (usuário × empresa × papel × representantes). */
  cacheScope: string;
  loading: boolean;
};

/**
 * Perfil de tela da área Metas. É apenas apresentação: a autorização real fica no banco
 * (RPCs performance_goal_* conferem papel e empresa) e no portal do representante.
 */
export function useMetasViewer(): MetasViewer {
  const { data, isLoading } = useQuery({
    queryKey: ["performance-metas", "viewer"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) {
        return {
          role: "representante" as MetasViewerRole,
          repIds: [] as string[],
          cacheScope: "anon",
        };
      }
      const [{ data: roleRows }, { data: reps }, { data: companyId }] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", uid),
        supabase.from("representatives").select("id").eq("user_id", uid),
        supabase.rpc("current_company_id"),
      ]);
      const role = viewerRoleFromRoles((roleRows ?? []).map((r) => String(r.role)));
      const repIds = (reps ?? []).map((r) => r.id).sort();
      const cacheScope = `${uid}|${companyId ?? ""}|${role}|${repIds.join(",")}`;
      return { role, repIds, cacheScope };
    },
  });

  const cacheScope = data?.cacheScope ?? "";
  useEffect(() => {
    if (cacheScope) sincronizarContextoCacheNewline(cacheScope);
  }, [cacheScope]);

  return {
    role: data?.role ?? "representante",
    repIds: data?.repIds ?? [],
    cacheScope,
    loading: isLoading,
  };
}
