import { describe, expect, it } from "vitest";
import {
  commentsForFamily,
  formatInputDate,
  todayInputDate,
  type GoalComment,
} from "./performance-goal-comments";

const c = (id: string, familia: string, created_at: string, replaced = false): GoalComment => ({
  id,
  familia,
  contexto: "imersao_campo",
  comentario: id,
  inputado_por: "Felipe",
  data_input: "2026-12-01",
  author_id: "u",
  author_name: "Autor",
  created_at,
  edited_at: null,
  edited_by_name: null,
  replaced_at: replaced ? "2026-12-02T00:00:00Z" : null,
});

describe("commentsForFamily", () => {
  it("separa vigente e histórico do portfólio, mais recente primeiro", () => {
    const list = [
      c("a", "decor_newline", "2026-11-01T00:00:00Z", true),
      c("b", "decor_newline", "2026-11-10T00:00:00Z", true),
      c("v", "decor_newline", "2026-12-01T00:00:00Z"),
      c("x", "perfil", "2026-12-01T00:00:00Z"),
    ];
    const r = commentsForFamily(list, "decor_newline");
    expect(r.vigente?.id).toBe("v");
    expect(r.historico.map((h) => h.id)).toEqual(["b", "a"]);
    expect(commentsForFamily(list, "pro_led")).toEqual({ vigente: null, historico: [] });
  });
});

describe("datas do input", () => {
  it("formata data pura sem fuso", () => {
    expect(formatInputDate("2026-12-01")).toBe("01/12/2026");
    expect(formatInputDate(null)).toBe("—");
    expect(todayInputDate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});
