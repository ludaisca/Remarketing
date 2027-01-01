import { ChevronsUpDownIcon, CloudDownloadIcon, LogOutIcon, MenuIcon, PaletteIcon, SearchIcon, TriangleAlertIcon } from "lucide-react";
import { cn } from "cn";
import { type ReactNode, useCallback, useContext, useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { useIsMobile } from "@/hooks/use-mobile";
import { TRAZO } from "./apariencia";
import { Buscar } from "./Buscar";
import { ContextoBuscar, ContextoYo, PERMISO, useEstado, usePermiso } from "./estado";
import { diaCalendario, fechaHora, sumarDias } from "./formato";
import { AREAS, ubicar, visibles } from "./mapa";
import { iniciales } from "./piezas";
import { Enlace, ir, useRuta } from "./ruta";

export const Simbolo = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8 shrink-0 text-(--acento-claro)", className)}><rect width="32" height="32" rx="8" fill="currentColor" /><g dangerouslySetInnerHTML={{ __html: TRAZO }} /></svg>
);
export const Marca = () => <span className="flex items-center gap-2.5 text-lg font-semibold tracking-tight"><Simbolo />Remarketing</span>;

const ATAJO = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";

export function Armazon({ alSalir, children }: { alSalir: () => void; children: ReactNode }) {
  const [buscando, setBuscando] = useState(false);
  const { camino } = useRuta();
  const telefono = useIsMobile();
  // Una conversación ocupa todo el teléfono.
  const plena = /^\/chats\/./.test(camino);
  return (
    <ContextoBuscar value={useCallback(() => setBuscando(true), [])}>
      <SidebarProvider defaultOpen={!document.cookie.includes("sidebar_state=false")}>
        {!telefono && <Menu alSalir={alSalir} alBuscar={() => setBuscando(true)} />}
        <SidebarInset className={cn("min-w-0 md:h-[calc(100svh-1rem)] md:overflow-hidden md:ring-1 md:ring-foreground/5", !plena && "max-md:pb-(--barra)")}>{children}</SidebarInset>
      </SidebarProvider>
      {telefono && !plena && <BarraDeAbajo alSalir={alSalir} />}
      <Buscar abierto={buscando} alCambiar={setBuscando} alSalir={alSalir} />
    </ContextoBuscar>
  );
}

function Menu({ alSalir, alBuscar }: { alSalir: () => void; alBuscar: () => void }) {
  const { camino } = useRuta();
  const { admin } = usePermiso();
  const actual = ubicar(camino).area.id;
  const sinLeer = useEstado().pulso?.sin_leer ?? 0;
  const yo = useContext(ContextoYo);
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="gap-3">
        <Enlace a="/" className="flex items-center gap-2.5 rounded-md p-1 text-base font-semibold tracking-tight text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring group-data-[collapsible=icon]:p-0"><Simbolo /><span className="group-data-[collapsible=icon]:hidden">Remarketing</span></Enlace>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Buscar" onClick={alBuscar} className="border border-sidebar-border bg-card text-muted-foreground group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent">
              <SearchIcon /><span className="flex-1">Buscar</span><kbd className="font-sans text-xs group-data-[collapsible=icon]:hidden">{ATAJO}</kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Principal">
            <SidebarMenu className="gap-1">
              {AREAS.map((area) => {
                const a = visibles(area, admin)[0]!.a;
                const aqui = area.id === actual;
                const n = area.id === "chats" ? sinLeer : 0;
                return (
                  <SidebarMenuItem key={area.id}>
                    <SidebarMenuButton isActive={aqui} tooltip={n ? `${area.nombre}: ${n} sin leer` : area.nombre} render={<Enlace a={a} aria-current={aqui ? "true" : undefined} />} className="data-active:[&_svg]:text-primary">
                      <area.icono /><span>{area.nombre}</span>
                    </SidebarMenuButton>
                    {n > 0 && <SidebarMenuBadge className="top-1/2! h-5 -translate-y-1/2 rounded-full bg-primary px-1.5 text-primary-foreground peer-data-active/menu-button:text-primary-foreground peer-hover/menu-button:text-primary-foreground">{n > 99 ? "99+" : n}</SidebarMenuBadge>}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu className="gap-1">
          <Situacion />
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger render={<SidebarMenuButton size="lg" tooltip={yo.nombre} />}>
                <Inicial /><span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden"><span className="truncate font-medium text-foreground">{yo.nombre}</span><span className="truncate text-xs text-muted-foreground">{PERMISO[yo.permiso]}</span></span>
                <ChevronsUpDownIcon className="text-muted-foreground group-data-[collapsible=icon]:hidden" />
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" className="min-w-52">
                <DropdownMenuItem onClick={() => ir("/personalizacion")}><PaletteIcon />Personalización</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={alSalir}><LogOutIcon />Salir</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

const Inicial = () => <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/12 text-xs font-semibold text-primary">{iniciales(useContext(ContextoYo).nombre)}</span>;

const ABAJO = ["inicio", "chats", "seleccion", "mensajes"];

/** El menú del teléfono: lo de todos los días a un toque y lo demás en «Más». */
function BarraDeAbajo({ alSalir }: { alSalir: () => void }) {
  const { camino } = useRuta();
  const { admin } = usePermiso();
  const yo = useContext(ContextoYo);
  const [mas, setMas] = useState(false);
  const sinLeer = useEstado().pulso?.sin_leer ?? 0;
  const actual = ubicar(camino).area.id;
  const clase = (aqui: boolean) => cn("relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium outline-none focus-visible:bg-muted", aqui ? "text-primary" : "text-muted-foreground");
  const pastilla = (aqui: boolean) => cn("flex h-7 w-14 items-center justify-center rounded-full transition-colors [&_svg]:size-5", aqui && "bg-primary/12");
  return (
    <>
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 flex h-(--barra) border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm">
        {AREAS.filter((a) => ABAJO.includes(a.id)).map((area) => {
          const aqui = actual === area.id;
          return (
            <Enlace key={area.id} a={area.lugares[0]!.a} aria-current={aqui ? "page" : undefined} className={clase(aqui)}>
              <span className={pastilla(aqui)}><area.icono aria-hidden /></span>{area.nombre}
              {area.id === "chats" && sinLeer > 0 && <span className="absolute top-1 left-1/2 ml-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[0.625rem] font-semibold text-primary-foreground tabular-nums"><span className="sr-only">Sin leer: </span>{sinLeer > 99 ? "99+" : sinLeer}</span>}
            </Enlace>
          );
        })}
        <button type="button" onClick={() => setMas(true)} className={clase(!ABAJO.includes(actual))}><span className={pastilla(!ABAJO.includes(actual))}><MenuIcon aria-hidden /></span>Más</button>
      </nav>
      <Sheet open={mas} onOpenChange={setMas}>
        <SheetContent side="bottom" showCloseButton={false} className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <SheetTitle className="sr-only">Más</SheetTitle>
          <SheetDescription className="sr-only">Las demás páginas y tu cuenta</SheetDescription>
          <span aria-hidden className="mx-auto mb-4 h-1 w-10 shrink-0 rounded-full bg-muted-foreground/30" />
          {AREAS.filter((a) => !ABAJO.includes(a.id)).map((area) => (
            <section key={area.id} className="mb-4 grid gap-2">
              <h2 className="text-sm font-medium text-muted-foreground">{area.nombre}</h2>
              <ul className="grid grid-cols-2 gap-2">
                {visibles(area, admin).map((l) => (
                  <li key={l.a}>
                    <Enlace a={l.a} onClick={() => setMas(false)} aria-current={camino === l.a ? "page" : undefined} className="flex h-full min-h-12 items-center gap-2.5 rounded-lg bg-muted/60 px-3 py-2 leading-tight font-medium aria-[current]:bg-primary/12 aria-[current]:text-primary"><l.icono aria-hidden className="size-4.5 shrink-0 text-muted-foreground in-aria-[current]:text-primary" />{l.nombre}</Enlace>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <div className="flex items-center gap-3 border-t pt-4">
            <Inicial /><span className="grid min-w-0 flex-1 leading-tight"><span className="truncate font-medium">{yo.nombre}</span><span className="text-xs text-muted-foreground">{PERMISO[yo.permiso]}</span></span>
            <button type="button" onClick={alSalir} className="flex h-(--alto) items-center gap-1.5 rounded-lg px-3 font-medium hover:bg-muted"><LogOutIcon className="size-4" />Salir</button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Qué está pasando ahora, o qué tan frescos están los datos. */
export function useSituacion(): { ocupado: boolean; ojo: boolean; arriba: string; abajo: string; avance: number | undefined } | null {
  const { seleccion: s, descargas, enCurso } = useEstado();
  if (!s || !descargas) return null;
  const d = descargas.descargas[0];
  const i = s.ultimoIntento;
  if (d && enCurso) return { ocupado: true, ojo: false, arriba: d.cancelar ? "Cancelando la descarga" : "Descargando de Limenka", abajo: `${d.listos + d.fallidos} de ${d.tramos} periodos`, avance: d.tramos ? ((d.listos + d.fallidos) / d.tramos) * 100 : 0 };
  if (i?.estado === "en_curso" || i?.estado === "pendiente") {
    const espera = i.estado === "pendiente";
    return { ocupado: true, ojo: false, arriba: "Aplicando las reglas", abajo: espera ? "Empieza en unos segundos" : `${i.avance}%`, avance: espera ? 0 : i.avance };
  }
  if (!s.calculo) return { ocupado: false, ojo: false, arriba: "Sin datos todavía", abajo: "Haz una descarga de Limenka", avance: undefined };
  const hasta = s.calculo.datos_hasta;
  const mal = d !== undefined && (d.estado === "fallida" || d.estado === "con_fallas");
  return {
    ocupado: false, ojo: mal || (hasta !== null && hasta < sumarDias(s.hoy, -1)), avance: undefined,
    arriba: hasta ? `Datos al ${diaCalendario(hasta)}` : "Lista calculada", abajo: mal ? "La última descarga quedó incompleta" : `Calculado el ${fechaHora(s.calculo.terminado_en)}`,
  };
}

function Situacion() {
  const s = useSituacion();
  const { state } = useSidebar();
  if (!s) return null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton size="lg" tooltip={`${s.arriba}. ${s.abajo}`} render={<Enlace a="/descargas" />} className="group-data-[collapsible=icon]:justify-center">
        <span className="flex w-8 shrink-0 justify-center group-data-[collapsible=icon]:w-auto">{s.ocupado ? <Spinner /> : s.ojo ? <TriangleAlertIcon className="text-warning" /> : <CloudDownloadIcon className="text-muted-foreground" />}</span>
        <span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
          <span className="truncate text-sm">{s.arriba}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">{s.abajo}</span>
        </span>
      </SidebarMenuButton>
      {s.avance !== undefined && state === "expanded" && <Progress value={s.avance} aria-label={s.arriba} className="px-2 pb-1" />}
    </SidebarMenuItem>
  );
}
