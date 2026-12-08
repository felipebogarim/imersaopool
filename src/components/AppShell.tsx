import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import { BarChart3, Users, Briefcase, Tag, UserCog, LogOut, FileSearch, TrendingUp, Building2, MessageSquare, Repeat, Shield, ShieldCheck, Database, Package, ChevronDown, Inbox, BookOpen, Lightbulb, Sparkles, ListChecks, HardDriveDownload, FileText, ScrollText, KeyRound, LineChart, Wrench, Menu, X, Lock, User, RefreshCw, LayoutGrid, CalendarDays, FileClock, Kanban } from "lucide-react";
import { Fragment, useState, useEffect, type ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BrandMark, PoolFlowLogo } from "@/components/Brand";
import newlineLogo from "@/assets/newline-logo.png.asset.json";

import { cn } from "@/lib/utils";
import { BrainFloating } from "@/components/brain/BrainFloating";
import { PasskeyEnrollmentPrompt } from "@/components/auth/PasskeyEnrollmentPrompt";
import { Button } from "@/components/ui/button";
import { ConfidentialityModal } from "@/components/ConfidentialityModal";
import { ForcePasswordChange } from "@/components/ForcePasswordChange";
import { AdminMfaBanner } from "@/components/mfa/AdminMfaBanner";
import { SensitiveAdminGate } from "@/components/mfa/SensitiveAdminGate";
import { MASTER_EMAIL, NAV_TREE, navKeyForPath, type NavGroup } from "@/lib/nav-tree";
import { useNavAccess } from "@/hooks/useNavAccess";
import { purgeAppCaches, hardReload } from "@/lib/app-refresh";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const ICONS: Record<string, typeof BarChart3> = {
  home: Inbox,
  "bi-diretor": BarChart3,
  inteligencia: Sparkles,
  performance: TrendingUp,
  "performance.reps": TrendingUp,
  "performance.bi-clientes": BarChart3,
  imersoes: FileSearch,
  "kanban-acoes": Kanban,
  "analises.sintese-tipos": LineChart,
  "analises.visao-rep-2": Users,
  "analises.visao-imersao-2": FileSearch,
  "analises.relatorios-executivos": FileText,
  precos: Tag,
  "price.comparativos": BarChart3,
  "price.mapa": LineChart,
  "price.simulador": Wrench,
  "mapa-acoes": LayoutGrid,
  "inputs-relatorios": Inbox,
  "inputs.imersoes": FileSearch,
  "inputs.fontes": Lightbulb,
  "inputs.entrevistas": MessageSquare,
  "inputs.forms": FileText,
  "dados-mercado": Building2,
  "price.tabelas": FileText,
  "price.competidores": Users,
  bases: Database,
  "representantes.lista": Users,
  "clientes.lista": Briefcase,
  "bases.roteiros": BookOpen,
  "bases.produtos": Package,
  "bases.familias": Package,
  ferramentas: Wrench,
  "ferramentas.gerador-performance": Sparkles,
  "ferramentas.transcricao": FileText,
  "ferramentas.tarefas": ListChecks,
  "ferramentas.agenda": CalendarDays,
  "ferramentas.manuais": BookOpen,
  "ferramentas.tabela-precos": Tag,
  admin: Shield,
  "admin.auditoria-seguranca": Shield,
  "admin.conformidade": FileText,
  "admin.mfa": KeyRound,
  "admin.mfa-politica": Shield,
  "admin.mfa-recuperacao": KeyRound,
  "admin.lgpd": ShieldCheck,
  "admin.criterios-seguranca": ShieldCheck,
  "admin.backup": HardDriveDownload,
  "admin.usuarios": UserCog,
  "admin.agentes": Users,
  "admin.permissoes": ShieldCheck,
  "em-revisao": FileClock,
};

// Label span: hidden when sidebar is collapsed on desktop; shown on hover or when mobile drawer is open.
const LBL = "hidden group-hover/sidebar:inline group-data-[mobile-open=true]/sidebar:inline whitespace-nowrap";
// Chevron / secondary UI: only when expanded (hover or mobile-open).
const ONLY_EXPANDED = "hidden group-hover/sidebar:flex group-data-[mobile-open=true]/sidebar:flex";

// Expanded-only block content (sub-items): hidden on the collapsed desktop rail.
const ONLY_EXPANDED_BLOCK = "hidden group-hover/sidebar:block group-data-[mobile-open=true]/sidebar:block";

function isChildActive(pathname: string, to: string) {
  return (
    pathname === to ||
    (to !== "/representantes" && to !== "/clientes" && pathname.startsWith(to + "/"))
  );
}

// Azul neon do menu (sobre o fundo preto). Classes literais para o Tailwind encontrar.
const NEON_ICON = "text-sky-400 drop-shadow-[0_0_6px_rgba(56,189,248,0.55)]";

/** Top-level single link (Home, BI Diretor…): plain row with neon icon. */
function NavItem({ to, label, Icon, active }: { to: string; label: string; Icon: typeof BarChart3; active: boolean }) {
  return (
    <Link
      to={to}
      title={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
        active
          ? "font-semibold text-sky-300 group-hover/sidebar:bg-sky-400/15 group-data-[mobile-open=true]/sidebar:bg-sky-400/15"
          : "text-sky-200/80 hover:bg-white/10 hover:text-sky-300"
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0", NEON_ICON, active && "text-sky-300")} />
      <span className={LBL}>{label}</span>
    </Link>
  );
}

/** Sub-item inside a chapter block: timeline dot + label; active = neon fill and side bar. */
function NavSubItem({
  label,
  active,
  to,
  onClick,
}: {
  label: string;
  active: boolean;
  to?: string;
  onClick?: () => void;
}) {
  const cls = cn(
    "group/sub relative flex w-full items-center rounded-lg py-1.5 pl-7 pr-2 text-left text-[13px] leading-snug transition-colors",
    active
      ? "bg-sky-400/15 font-semibold text-sky-300"
      : "font-normal text-sky-100/65 hover:bg-white/10 hover:text-sky-300"
  );
  const inner = (
    <>
      {/* Barra lateral do capítulo ativo, na borda esquerda do bloco */}
      {active && (
        <span
          aria-hidden
          className="absolute -left-2 top-1 bottom-1 w-[3px] rounded-r-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]"
        />
      )}
      {/* Ponto da linha do tempo */}
      <span
        aria-hidden
        className={cn(
          "absolute left-[11px] top-1/2 h-2 w-2 -translate-y-1/2 rounded-full",
          active
            ? "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]"
            : "border border-sky-200/50 bg-black group-hover/sub:border-sky-400"
        )}
      />
      <span className="truncate">{label}</span>
    </>
  );
  return to ? (
    <Link to={to} title={label} aria-current={active ? "page" : undefined} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" title={label} onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

/**
 * Chapter block. Recolhido: só o ícone neon (sem bloco). Aberto: bloco branco a 10% de opacidade,
 * título neon, seta e subitens ligados por uma linha vertical fina.
 */
function NavGroupBlock({
  group,
  pathname,
  visibleChildren,
  open,
  onToggle,
}: {
  group: NavGroup;
  pathname: string;
  visibleChildren: NavGroup["children"];
  /** Acordeão: só um capítulo aberto por vez (estado no AppShell). */
  open: boolean;
  onToggle: () => void;
}) {
  const hasActive = visibleChildren.some((c) => isChildActive(pathname, c.to));
  const Icon = ICONS[group.key] ?? Database;

  return (
    <div
      className={cn(
        "relative rounded-xl border border-transparent transition-colors",
        "group-hover/sidebar:bg-white/10 group-data-[mobile-open=true]/sidebar:bg-white/10",
        hasActive
          ? "group-hover/sidebar:border-sky-400/50 group-data-[mobile-open=true]/sidebar:border-sky-400/50"
          : "group-hover/sidebar:border-white/10 group-data-[mobile-open=true]/sidebar:border-white/10"
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        title={group.label}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition-colors hover:bg-white/10"
      >
        <span
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-md",
            hasActive && "bg-sky-400/15"
          )}
        >
          <Icon className={cn("h-4 w-4", NEON_ICON, hasActive && "text-sky-300")} />
        </span>
        <span className={cn("flex-1 truncate text-sm font-semibold text-sky-300", LBL)}>
          {group.label}
        </span>
        <ChevronDown
          className={cn(
            "mr-1 h-4 w-4 shrink-0 text-sky-300/70 transition-transform duration-200",
            open && "rotate-180",
            ONLY_EXPANDED
          )}
        />
      </button>
      {open && (
        <div className={cn("relative px-2 pb-2", ONLY_EXPANDED_BLOCK)}>
          {/* Linha vertical que conecta os subitens */}
          <span aria-hidden className="absolute left-[23px] top-3 bottom-5 w-px bg-sky-200/25" />
          <div className="relative space-y-0.5">
            {visibleChildren.map((item) => (
              <NavSubItem
                key={item.key}
                to={item.to}
                label={item.label}
                active={isChildActive(pathname, item.to)}
              />
            ))}
            {group.key === "ferramentas" && (
              <NavSubItem
                label="Tabela de Preços"
                active={false}
                onClick={() => toast.info("Tabela de Preços", { description: "Área em construção." })}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AccessDenied() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 px-6 text-center">
      <Lock className="h-10 w-10 text-muted-foreground" />
      <h2 className="text-xl font-semibold">Acesso não liberado</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        Seu perfil não tem permissão para esta seção. Solicite liberação ao administrador em
        <strong> Admin → Permissões</strong>.
      </p>
    </div>
  );
}

function initials(name?: string | null) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : "")).toUpperCase();
}

function UserMenu({
  name,
  email,
  trigger,
  align,
  onSignOut,
}: {
  name: string;
  email: string | null;
  trigger: ReactNode;
  align: "start" | "end";
  onSignOut: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} side="top" className="w-60">
        <DropdownMenuLabel className="leading-tight">
          <span className="block truncate">{name}</span>
          {email && <span className="block text-xs font-normal text-muted-foreground truncate">{email}</span>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/perfil">
            <User className="h-4 w-4" /> Editar perfil
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/perfil" hash="senha">
            <KeyRound className="h-4 w-4" /> Atualizar senha
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => { void hardReload(); }}>
          <RefreshCw className="h-4 w-4" /> Atualizar aplicação
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onSignOut()} className="text-destructive focus:text-destructive">
          <LogOut className="h-4 w-4" /> Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}



export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const pathname = useRouterState({ select: s => s.location.pathname });
  const isAccessGatePage = pathname === "/nda" || pathname === "/aceite-termos";
  const [mobileOpen, setMobileOpen] = useState(false);
  const access = useNavAccess();
  // Close mobile drawer on route change
  useEffect(() => { setMobileOpen(false); }, [pathname]);

  const { data: workspace } = useQuery({
    queryKey: ["workspace-header"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) return null;
      const [{ data: profile }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("active_company_id, full_name, email").eq("id", uid).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", uid),
      ]);
      const roleList = (roles ?? []).map((r: any) => r.role);
      const isAdmin = roleList.includes("admin");
      const isComercialOnly = roleList.length > 0 && roleList.every((r: string) => r === "comercial");
      let companyName: string | null = null;
      if (profile?.active_company_id) {
        const { data: c } = await supabase.from("companies").select("nome").eq("id", profile.active_company_id).maybeSingle();
        companyName = c?.nome ?? null;
      }
      const email = u.user?.email ?? profile?.email ?? null;
      return {
        isAdmin,
        isComercialOnly,
        companyName,
        userName: profile?.full_name ?? email ?? "Minha conta",
        userEmail: email,
      };
    },
  });

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    await purgeAppCaches();
    navigate({ to: "/auth", replace: true });
  }

  const isMasterUser = (workspace?.userEmail ?? "").toLowerCase() === MASTER_EMAIL;

  const required = navKeyForPath(pathname);
  const blocked =
    !access.loading &&
    !!required &&
    (!access.can(required.groupKey) || (required.itemKey ? !access.can(required.itemKey) : false));

  const visibleGroups = NAV_TREE.map(g => {
    if (g.adminOnly && !workspace?.isAdmin) return null;
    const children = g.children.filter(c => access.can(c.key) && (!c.masterOnly || isMasterUser));
    if (g.children.length > 0) {
      if (children.length === 0) return null;
    } else if (!access.can(g.key)) {
      return null;
    }
    return { group: g, children };
  }).filter(Boolean) as { group: NavGroup; children: NavGroup["children"] }[];

  // Menu em acordeão: abrir um capítulo recolhe o anterior. Abre o da página atual e o
  // acompanha ao navegar para outro capítulo.
  const activeGroupKey =
    visibleGroups.find(({ children }) => children.some(c => isChildActive(pathname, c.to)))?.group.key ?? null;
  const [openGroup, setOpenGroup] = useState<string | null>(activeGroupKey);
  useEffect(() => {
    if (activeGroupKey) setOpenGroup(activeGroupKey);
  }, [activeGroupKey]);

  // Sem permissão na rota atual: prioriza Performance, senão a primeira área liberada
  const canPerformance = access.can("representantes") && access.can("representantes.performance");
  const firstAllowedTo = canPerformance
    ? "/representantes/performance"
    : visibleGroups.length
      ? (visibleGroups[0].children[0]?.to ?? visibleGroups[0].group.to ?? null)
      : null;
  useEffect(() => {
    if (blocked && firstAllowedTo && firstAllowedTo !== pathname) {
      navigate({ to: firstAllowedTo as any, replace: true });
    }
  }, [blocked, firstAllowedTo, pathname, navigate]);


  return (
    <div className="min-h-screen flex">
      {/* Spacer to reserve the collapsed rail width in layout (desktop only) */}
      <div className="hidden md:block w-16 shrink-0" aria-hidden />
      {/* Mobile backdrop */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Fechar menu"
          onClick={() => setMobileOpen(false)}
          className="md:hidden fixed inset-0 z-30 bg-black/50 backdrop-blur-sm"
        />
      )}
      <aside
        data-mobile-open={mobileOpen ? "true" : "false"}
        className={cn(
          "dark group/sidebar fixed inset-y-0 left-0 z-40 border-r border-white/10 bg-black text-sidebar-foreground flex flex-col overflow-hidden transition-[width,transform] duration-200 ease-out",
          // Desktop: rail that expands on hover
          "md:w-16 md:hover:w-72 md:translate-x-0",
          // Mobile: full drawer, off-canvas by default
          mobileOpen ? "w-72 translate-x-0" : "w-16 -translate-x-full md:translate-x-0"
        )}
      >
        <div className="p-3 border-b border-sidebar-border flex items-center gap-3 h-[73px]">
          {workspace?.companyName?.toLowerCase().includes("newline") ? (
            <img src={newlineLogo.url} alt="Newline" className="h-8 w-auto shrink-0 object-contain" />
          ) : workspace?.companyName?.toLowerCase().includes("flow") ? (
            <PoolFlowLogo className="h-8 shrink-0" />
          ) : (
            <BrandMark className="h-8 shrink-0" />
          )}
          <p className={cn("text-[10px] uppercase tracking-widest text-muted-foreground", LBL)}>Imersões Comerciais</p>
        </div>

        <nav className="flex-1 p-3 space-y-2 overflow-y-auto overflow-x-hidden">
          {workspace?.isComercialOnly ? (
            <NavItem
              to="/admin/gerador-performance"
              label="Gerador de Performance"
              Icon={Sparkles}
              active={pathname === "/admin/gerador-performance"}
            />
          ) : (
            <>
              {visibleGroups.map(({ group, children }) =>
                group.children.length === 0 && group.to ? (
                  <NavItem
                    key={group.key}
                    to={group.to}
                    label={group.label}
                    Icon={ICONS[group.key] ?? Database}
                    active={pathname === group.to || pathname.startsWith(group.to + "/")}
                  />
                ) : (
                  <Fragment key={group.key}>
                    {/* Linha entre capítulos */}
                    <div aria-hidden className="mx-1 h-px bg-white/10" />
                    <NavGroupBlock
                      group={group}
                      pathname={pathname}
                      visibleChildren={children}
                      open={openGroup === group.key}
                      onToggle={() => setOpenGroup(k => (k === group.key ? null : group.key))}
                    />
                  </Fragment>
                )
              )}
            </>
          )}
        </nav>

        <div className="p-3 border-t border-sidebar-border space-y-2">
          <div className={cn("px-2 py-1.5 rounded-md bg-sidebar-accent/30", "hidden group-hover/sidebar:block group-data-[mobile-open=true]/sidebar:block")}>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Empresa ativa</p>
            <p className="text-sm font-semibold truncate">{workspace?.companyName ?? "—"}</p>
          </div>
          {workspace?.isAdmin && (
            <Button asChild variant="outline" size="sm" className="w-full justify-start px-2" title="Trocar empresa">
              <Link to="/empresas">
                <Repeat className="h-4 w-4 shrink-0" />
                <span className={cn("ml-2", LBL)}>Trocar empresa</span>
              </Link>
            </Button>
          )}
          <Button asChild variant="ghost" size="sm" className="w-full justify-start px-2 text-muted-foreground" title="Termos de Uso">
            <Link to="/termos-de-uso">
              <ScrollText className="h-4 w-4 shrink-0" />
              <span className={cn("ml-2", LBL)}>Termos de Uso</span>
            </Link>
          </Button>
          <UserMenu
            name={workspace?.userName ?? "Minha conta"}
            email={workspace?.userEmail ?? null}
            onSignOut={signOut}
            align="start"
            trigger={
              <button
                type="button"
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-sidebar-accent/50 transition text-left"
                title="Minha conta"
              >
                <span className="h-7 w-7 shrink-0 rounded-full bg-primary/15 text-primary inline-flex items-center justify-center text-xs font-semibold">
                  {initials(workspace?.userName)}
                </span>
                <span className={cn("min-w-0", LBL)}>
                  <span className="block text-sm font-medium truncate">{workspace?.userName ?? "Minha conta"}</span>
                  <span className="block text-[11px] text-muted-foreground truncate">{workspace?.userEmail ?? ""}</span>
                </span>
              </button>
            }
          />
        </div>
      </aside>
      <main className="flex-1 min-w-0 overflow-x-hidden relative">
        {/* Mobile top bar with hamburger */}
        <div className="md:hidden sticky top-0 z-20 flex items-center gap-2 h-12 px-3 border-b border-border bg-background/95 backdrop-blur">
          <button
            type="button"
            aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"}
            onClick={() => setMobileOpen(o => !o)}
            className="inline-flex items-center justify-center h-9 w-9 rounded-md hover:bg-muted transition"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <div className="flex items-center gap-2 min-w-0">
            {workspace?.companyName?.toLowerCase().includes("newline") ? (
              <img src={newlineLogo.url} alt="Newline" className="h-6 w-auto shrink-0 object-contain" />
            ) : workspace?.companyName?.toLowerCase().includes("flow") ? (
              <PoolFlowLogo className="h-6 shrink-0" />
            ) : (
              <BrandMark className="h-6 shrink-0" />
            )}
            <span className="text-xs uppercase tracking-widest text-muted-foreground truncate">Imersões</span>
          </div>

          <div className="ml-auto">
            <UserMenu
              name={workspace?.userName ?? "Minha conta"}
              email={workspace?.userEmail ?? null}
              onSignOut={signOut}
              align="end"
              trigger={
                <button
                  type="button"
                  aria-label="Minha conta"
                  className="h-8 w-8 rounded-full bg-primary/15 text-primary inline-flex items-center justify-center text-xs font-semibold"
                >
                  {initials(workspace?.userName)}
                </button>
              }
            />
          </div>
        </div>
        {!isAccessGatePage && <AdminMfaBanner />}
        {blocked ? <AccessDenied /> : children}
      </main>
      {!isAccessGatePage && <ForcePasswordChange />}
      {!isAccessGatePage && <ConfidentialityModal />}
      {!isAccessGatePage && <SensitiveAdminGate />}
      {!isAccessGatePage && <PasskeyEnrollmentPrompt />}
      {!isAccessGatePage && (
        <BrainFloating
          iface="plataforma"
          oculto={pathname === "/inteligencia" || pathname === "/inteligencia/"}
        />
      )}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, compact }: { title: string; subtitle?: string; actions?: ReactNode; compact?: boolean }) {
  return (
    <div className={cn("border-b border-border px-4 sm:px-8 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:gap-4", compact ? "py-3" : "py-5 sm:py-6")}>
      <div className="min-w-0">
        <h1 className={cn("font-bold tracking-tight truncate", compact ? "text-lg" : "text-xl sm:text-2xl")}>{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">{actions}</div>}
    </div>
  );
}
