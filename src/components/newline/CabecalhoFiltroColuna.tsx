import { useMemo } from "react";
import { Filter, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const MAX_OPCOES_FILTRO = 100;

export const foldTexto = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export type EstadoFiltroColuna = {
  texto: string;
  selecionados: Set<string> | null;
};

export type ColunaFiltroConfig<T> = {
  key: string;
  label: string;
  numeric?: boolean;
  valores: (item: T) => string[];
  textoBusca: (item: T) => string;
};

export function filtroColunaAtivo(f: EstadoFiltroColuna | undefined): boolean {
  return Boolean(f && (f.texto.trim() !== "" || f.selecionados !== null));
}

export function itemPassaFiltroColuna<T>(
  item: T,
  col: ColunaFiltroConfig<T>,
  f: EstadoFiltroColuna | undefined,
): boolean {
  if (!f) return true;
  const termo = foldTexto(f.texto.trim());
  if (termo && !foldTexto(col.textoBusca(item)).includes(termo)) return false;
  if (f.selecionados !== null) {
    const vals = col.valores(item);
    if (!vals.some((v) => f.selecionados!.has(v))) return false;
  }
  return true;
}

type CabecalhoFiltroColunaProps<T> = {
  col: ColunaFiltroConfig<T>;
  aberto: boolean;
  onOpenChange: (open: boolean) => void;
  filtro: EstadoFiltroColuna | undefined;
  itensBase: T[];
  onChange: (proximo: EstadoFiltroColuna | undefined) => void;
};

export function CabecalhoFiltroColuna<T>({
  col,
  aberto,
  onOpenChange,
  filtro,
  itensBase,
  onChange,
}: CabecalhoFiltroColunaProps<T>) {
  const texto = filtro?.texto ?? "";
  const selecionados = filtro?.selecionados ?? null;
  const ativo = filtroColunaAtivo(filtro);

  const opcoes = useMemo(() => {
    if (!aberto) return [];
    const contagens = new Map<string, number>();
    for (const item of itensBase) {
      for (const v of col.valores(item)) {
        contagens.set(v, (contagens.get(v) ?? 0) + 1);
      }
    }
    const termo = foldTexto(texto.trim());
    return [...contagens.entries()]
      .filter(([valor]) => !termo || foldTexto(valor).includes(termo))
      .sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [aberto, itensBase, col, texto]);

  const opcoesVisiveis = opcoes.slice(0, MAX_OPCOES_FILTRO);

  function atualizarTexto(novoTexto: string) {
    if (!novoTexto && selecionados === null) {
      onChange(undefined);
      return;
    }
    onChange({ texto: novoTexto, selecionados });
  }

  function alternarValor(valor: string) {
    const baseSet = selecionados === null ? new Set(opcoes.map(([v]) => v)) : new Set(selecionados);
    if (baseSet.has(valor)) baseSet.delete(valor);
    else baseSet.add(valor);
    if (selecionados !== null && baseSet.size === opcoes.length && !texto.trim()) {
      onChange(undefined);
      return;
    }
    onChange({ texto, selecionados: baseSet });
  }

  function selecionarTodos() {
    if (!texto.trim()) {
      onChange(undefined);
      return;
    }
    onChange({ texto, selecionados: null });
  }

  function desmarcarTodos() {
    onChange({ texto, selecionados: new Set() });
  }

  return (
    <th className="px-2 py-2 align-middle">
      <Popover open={aberto} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Filtrar por ${col.label}`}
            className={`group flex w-full items-center justify-between gap-1.5 rounded px-1.5 py-1 text-left text-xs font-semibold uppercase tracking-wide transition-colors hover:bg-background/80 ${
              ativo ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span className="leading-tight">{col.label}</span>
            <Filter
              className={`h-3.5 w-3.5 shrink-0 ${
                ativo ? "fill-primary/20 text-primary" : "opacity-60 group-hover:opacity-100"
              }`}
            />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 space-y-2.5 p-3 normal-case font-normal">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">{col.label}</span>
            {ativo && (
              <button
                type="button"
                onClick={() => onChange(undefined)}
                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
              >
                <X className="h-3 w-3" />
                Limpar
              </button>
            )}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              autoFocus
              value={texto}
              inputMode={col.numeric ? "numeric" : undefined}
              onChange={(e) => atualizarTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onOpenChange(false);
              }}
              placeholder="Buscar digitando..."
              aria-label={`Buscar em ${col.label}`}
              className="h-8 pl-8 text-xs"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selecionarTodos}
                className="hover:text-foreground hover:underline"
              >
                Todos
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={desmarcarTodos}
                className="hover:text-foreground hover:underline"
              >
                Nenhum
              </button>
            </div>
            <span>{opcoes.length.toLocaleString("pt-BR")} opções</span>
          </div>
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-1.5">
            {opcoesVisiveis.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Nenhum valor encontrado.
              </p>
            ) : (
              opcoesVisiveis.map(([valor, qtd]) => {
                const marcado = selecionados === null || selecionados.has(valor);
                return (
                  <label
                    key={valor}
                    className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted"
                  >
                    <Checkbox checked={marcado} onCheckedChange={() => alternarValor(valor)} />
                    <span className="flex-1 truncate" title={valor}>
                      {valor}
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                      {qtd}
                    </span>
                  </label>
                );
              })
            )}
          </div>
          {opcoes.length > MAX_OPCOES_FILTRO && (
            <p className="text-[11px] text-muted-foreground">
              Mostrando {MAX_OPCOES_FILTRO} de {opcoes.length.toLocaleString("pt-BR")}. Digite para
              refinar.
            </p>
          )}
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="secondary"
              className="h-7 text-xs"
              onClick={() => onOpenChange(false)}
            >
              OK
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </th>
  );
}
