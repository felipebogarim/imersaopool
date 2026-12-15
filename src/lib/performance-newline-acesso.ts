// Quem vê a Performance Newline de um representante e com que nível de detalhe.
//   equipe  — administradores e gestores da empresa: valores em R$ e "Atualizar dados";
//   leitura — demais usuários da empresa e o próprio representante (portal externo): percentuais,
//             faróis e indicadores do mesmo período, sem valores em R$ e sem o botão.
export type NivelAcesso = "equipe" | "leitura";

export interface Papeis {
  equipe: boolean; // is_admin_or_gestor
  externo: boolean; // is_external_rep
  empresa: string | null; // current_company_id
}

export function nivelDeAcesso(
  p: Papeis,
  rep: { company_id: string; user_id: string | null },
  userId: string,
): NivelAcesso {
  if (p.externo) {
    if (rep.user_id !== userId) throw new Error("Acesso negado");
    return "leitura";
  }
  if (!p.empresa || p.empresa !== rep.company_id) throw new Error("Representante não encontrado");
  return p.equipe ? "equipe" : "leitura";
}
