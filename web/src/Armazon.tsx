import {
  BanIcon, BriefcaseBusinessIcon, CalendarCheck2Icon, ClipboardCheckIcon, CloudDownloadIcon, FileTextIcon, LayoutDashboardIcon, ListOrderedIcon, ImagesIcon, LogOutIcon, type LucideIcon, MessageCircleReplyIcon, MessageSquareTextIcon, MessagesSquareIcon,
  MoonIcon, PackageIcon, RadioTowerIcon, SlidersHorizontalIcon, SmartphoneIcon, SparklesIcon, StethoscopeIcon, SunIcon, SunMoonIcon, TriangleAlertIcon, UserRoundCogIcon, UserRoundXIcon, UsersRoundIcon,
} from "lucide-react";
import { cn } from "cn";
import { type ReactNode, useContext } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuBadge, SidebarMenuButton,
  SidebarMenuItem, SidebarProvider, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { ContextoYo, useEstado, usePermiso } from "./estado";
import { compacto, diaCalendario, fechaHora, sumarDias } from "./formato";
import { Enlace, useRuta } from "./ruta";
import { ponerTema, type Tema, useTema } from "./tema";

interface Seccion { a: string; nombre: string; icono: LucideIcon; cuenta?: number | undefined }

const TEMAS: [Tema, string, LucideIcon][] = [["claro", "Claro", SunIcon], ["oscuro", "Oscuro", MoonIcon], ["sistema", "Como el sistema", SunMoonIcon]];

const Simbolo = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground", className)}><RadioTowerIcon className="size-4" /></span>
);
export const Marca = () => <span className="flex items-center gap-2 font-medium"><Simbolo />Remarketing</span>;

export function Armazon({ alSalir, children }: { alSalir: () => void; children: ReactNode }) {
  return (
    <SidebarProvider defaultOpen={!document.cookie.includes("sidebar_state=false")}>
      <Menu alSalir={alSalir} />
      <SidebarInset className="min-w-0">{children}</SidebarInset>
    </SidebarProvider>
  );
}

function Menu({ alSalir }: { alSalir: () => void }) {
  const { seleccion } = useEstado();
  const tema = useTema();
  const { admin } = usePermiso();
  const yo = useContext(ContextoYo);
  const r = seleccion?.calculo?.resumen;
  const IconoTema = TEMAS.find(([t]) => t === tema)![2];
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<EnlaceDeMenu a="/" />}><Simbolo /><span className="font-medium">Remarketing</span></SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <Grupo
          titulo="Selección"
          secciones={[
            { a: "/", nombre: "Resumen", icono: LayoutDashboardIcon },
            { a: "/seleccion/lista", nombre: "Lista del día", icono: CalendarCheck2Icon, cuenta: seleccion?.lista?.total },
            { a: "/seleccion/fila", nombre: "En la fila", icono: ListOrderedIcon, cuenta: r?.enFila },
            { a: "/seleccion/fuera", nombre: "Quedan fuera", icono: UserRoundXIcon, cuenta: r && Object.values(r.motivos).reduce((a, n) => a + n, 0) },
            { a: "/seleccion/revision", nombre: "Revisión a mano", icono: ClipboardCheckIcon },
            { a: "/seleccion/reglas", nombre: "Reglas", icono: SlidersHorizontalIcon },
          ]}
        />
        <Grupo
          titulo="Mensajes"
          secciones={[
            { a: "/equipos", nombre: "Equipos", icono: StethoscopeIcon },
            { a: "/copys", nombre: "Copys", icono: MessageSquareTextIcon },
            { a: "/artes", nombre: "Artes", icono: ImagesIcon },
          ]}
        />
        <Grupo
          titulo="WhatsApp"
          secciones={[
            { a: "/numeros", nombre: "Números", icono: SmartphoneIcon },
            { a: "/respuestas", nombre: "Respuestas", icono: MessageCircleReplyIcon },
            { a: "/bajas", nombre: "No contactar", icono: BanIcon },
          ]}
        />
        <Grupo
          titulo="Datos de Limenka"
          secciones={[
            { a: "/datos/contactos", nombre: "Contactos", icono: UsersRoundIcon },
            { a: "/datos/cotizaciones", nombre: "Cotizaciones", icono: FileTextIcon },
            { a: "/datos/seguimientos", nombre: "Seguimientos", icono: MessagesSquareIcon },
            { a: "/datos/pedidos", nombre: "Pedidos", icono: PackageIcon },
            { a: "/datos/ejecutivos", nombre: "Ejecutivos", icono: BriefcaseBusinessIcon },
            { a: "/descargas", nombre: "Descargas", icono: CloudDownloadIcon },
          ]}
        />
        {admin && <Grupo titulo="Ajustes" secciones={[{ a: "/ia", nombre: "Inteligencia artificial", icono: SparklesIcon }, { a: "/usuarios", nombre: "Usuarios", icono: UserRoundCogIcon }]} />}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <Situacion />
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger render={<SidebarMenuButton tooltip="Apariencia" />}><IconoTema /><span>Apariencia</span></DropdownMenuTrigger>
              <DropdownMenuContent side="top" className="min-w-48">
                <DropdownMenuRadioGroup value={tema} onValueChange={(t) => ponerTema(t as Tema)}>
                  {TEMAS.map(([t, nombre, Icono]) => <DropdownMenuRadioItem key={t} value={t}><Icono />{nombre}</DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip={`Salir de ${yo.nombre}`} onClick={alSalir}><LogOutIcon /><span className="truncate">Salir<span className="text-muted-foreground"> · {yo.nombre}</span></span></SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

/** En el teléfono el menú tapa la pantalla: se cierra al elegir. */
function EnlaceDeMenu(props: Parameters<typeof Enlace>[0]) {
  const { setOpenMobile } = useSidebar();
  return <Enlace {...props} onClick={(e) => { props.onClick?.(e); setOpenMobile(false); }} />;
}

function Grupo({ titulo, secciones }: { titulo: string; secciones: Seccion[] }) {
  const { camino } = useRuta();
  const donde = camino === "/seleccion" ? "/" : camino;
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{titulo}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {secciones.map(({ a, nombre, icono: Icono, cuenta }) => {
            const actual = a === "/" ? donde === "/" : donde === a || donde.startsWith(`${a}/`);
            return (
              <SidebarMenuItem key={a}>
                <SidebarMenuButton isActive={actual} tooltip={nombre} render={<EnlaceDeMenu a={a} aria-current={actual ? "page" : undefined} />}><Icono /><span>{nombre}</span></SidebarMenuButton>
                {cuenta !== undefined && <SidebarMenuBadge className="font-normal text-muted-foreground">{compacto(cuenta)}</SidebarMenuBadge>}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/** Qué está pasando ahora, o qué tan frescos están los datos. */
function Situacion() {
  const { seleccion: s, descargas, enCurso } = useEstado();
  const { state } = useSidebar();
  if (!s || !descargas) return null;
  const d = descargas.descargas[0];
  const i = s.ultimoIntento;

  let icono = <CloudDownloadIcon />;
  let arriba = "Sin datos todavía";
  let abajo = "Haz una descarga de Limenka";
  let avance: number | undefined;
  if (d && enCurso) {
    icono = <Spinner />;
    arriba = d.cancelar ? "Cancelando la descarga" : "Descargando de Limenka";
    abajo = `${d.listos + d.fallidos} de ${d.tramos} periodos`;
    avance = d.tramos ? ((d.listos + d.fallidos) / d.tramos) * 100 : 0;
  } else if (i?.estado === "en_curso" || i?.estado === "pendiente") {
    icono = <Spinner />;
    arriba = "Aplicando las reglas";
    abajo = i.estado === "pendiente" ? "Empieza en unos segundos" : `${i.avance}%`;
    avance = i.estado === "pendiente" ? 0 : i.avance;
  } else if (s.calculo) {
    const hasta = s.calculo.datos_hasta;
    const viejos = hasta !== null && hasta < sumarDias(s.hoy, -1);
    const mal = d && (d.estado === "fallida" || d.estado === "con_fallas");
    if (viejos || mal) icono = <TriangleAlertIcon className="text-warning" />;
    arriba = hasta ? `Datos al ${diaCalendario(hasta)}` : "Lista calculada";
    abajo = mal ? "La última descarga quedó incompleta" : `Calculado el ${fechaHora(s.calculo.terminado_en)}`;
  }
  return (
    <SidebarMenuItem>
      <SidebarMenuButton size="lg" tooltip={`${arriba}. ${abajo}`} render={<EnlaceDeMenu a="/descargas" />} className="group-data-[collapsible=icon]:justify-center">
        {icono}
        <span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
          <span className="truncate text-sm">{arriba}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">{abajo}</span>
        </span>
      </SidebarMenuButton>
      {avance !== undefined && state === "expanded" && <Progress value={avance} aria-label={arriba} className="px-2 pb-1" />}
    </SidebarMenuItem>
  );
}
