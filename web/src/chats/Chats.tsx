import { BanIcon, MessagesSquareIcon } from "lucide-react";
import { cn } from "cn";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { useEstado, useLectura } from "../estado";
import { momento, numero as conComas, telefono, titulo } from "../formato";
import { Aviso, Buscador, DescargarCsv, Filtro, Filtros, Pagina, Vacio } from "../piezas";
import { Enlace, ir, ponerConsulta, useRuta } from "../ruta";
import { type Conectado, contenido, nombreDe } from "../whatsapp/comun";
import { Avatar, type Etiqueta, EtiquetaNivel, type FilaDeChat, Marca, NIVEL, type Nivel } from "./comun";
import { Conversacion, Palomitas } from "./Conversacion";

type Cuentas = Record<"todos" | "sin_leer" | "esperan" | "interesados" | "bajas" | "campana", number>;
const VISTAS: [valor: string, nombre: string, cuenta: keyof Cuentas][] = [["", "Todos", "todos"], ["sin_leer", "Sin leer", "sin_leer"], ["esperan", "Por contestar", "esperan"], ["interesados", "Interesados", "interesados"]];
const FILTROS = ["numero", "etiqueta", "nivel"];

export function Chats() {
  const { camino, consulta } = useRuta();
  const [, , numero, persona] = camino.split("/");
  const telefono = useIsMobile();
  const abierto = numero && persona ? `${numero}/${decodeURIComponent(persona)}` : undefined;
  if (telefono && abierto) return <Conversacion key={abierto} cual={abierto} />;
  return (
    <Pagina titulo="Chats" llena>
      <div className="flex min-h-0 flex-1">
        <Lista abierto={abierto} consulta={consulta} />
        {!telefono && (
          <div className={cn("min-w-0 flex-1 lg:border-l", !abierto && "max-lg:hidden")}>
            {abierto ? <Conversacion key={abierto} cual={abierto} /> : (
              <div className="fondo-chat flex h-full items-center justify-center"><Vacio icono={<MessagesSquareIcon />} titulo="Elige una conversación">Lo que escriben a tus números aparece a la izquierda, con lo más reciente arriba.</Vacio></div>
            )}
          </div>
        )}
      </div>
    </Pagina>
  );
}

function Lista({ abierto, consulta }: { abierto: string | undefined; consulta: URLSearchParams }) {
  const { pulso } = useEstado();
  const [cuantos, setCuantos] = useState(40);
  const filtros = new URLSearchParams(consulta).toString();
  // El sello cambia cuando cambia cualquier conversación: obliga a leer de nuevo.
  const { datos, error, cargando } = useLectura<{ total: number; filas: FilaDeChat[]; cuentas: Cuentas }>(`/chats?${filtros}&cuantos=${cuantos}&sello=${pulso?.sello ?? ""}`);
  const numeros = useLectura<Conectado>("/numeros").datos?.numeros;
  const etiquetas = useLectura<{ etiquetas: Etiqueta[] }>("/etiquetas").datos?.etiquetas ?? [];
  const valor = (k: string) => consulta.get(k) ?? "";
  const ver = valor("ver");
  const especial = ver === "bajas" || ver === "campana";
  const activos = FILTROS.filter((k) => valor(k)).length + (especial ? 1 : 0);
  const filtrado = activos > 0 || ver !== "" || valor("texto") !== "";
  const limpiar = () => ir(camino());
  return (
    <section aria-label="Conversaciones" className={cn("flex min-h-0 w-full flex-col lg:w-[22rem] lg:shrink-0 2xl:w-96", abierto && "max-lg:hidden")}>
      <div className="grid gap-2 p-3">
        <div className="flex items-center gap-2 [&>*:first-child]:flex-1">
          <Buscador valor={valor("texto")} pista="Nombre, teléfono o palabra" alCambiar={(t) => ponerConsulta({ texto: t }, true)} />
          <MasFiltros activos={activos} alLimpiar={() => ponerConsulta({ numero: null, etiqueta: null, nivel: null, ...(especial && { ver: null }) })}>
            {(numeros?.length ?? 0) > 1 && <Filtro titulo="Número" todos="Todos los números" valor={valor("numero")} valores={numeros!.map((n) => [n.id, nombreDe(n)])} alElegir={(v) => ponerConsulta({ numero: v })} />}
            <Filtro titulo="Interés" todos="Cualquier interés" valor={valor("nivel")} valores={(Object.keys(NIVEL) as Nivel[]).reverse().map((n) => [n, NIVEL[n][0]])} alElegir={(v) => ponerConsulta({ nivel: v })} />
            <Filtro titulo="Etiqueta" todos="Todas las etiquetas" valor={valor("etiqueta")} valores={etiquetas.map((e) => [String(e.id), e.nombre])} alElegir={(v) => ponerConsulta({ etiqueta: v })} />
            <Filtro titulo="Otras" todos="Las de siempre" valor={especial ? ver : ""} valores={[["campana", "Recibieron campaña y no contestan"], ["bajas", "Pidieron la baja"]]} alElegir={(v) => ponerConsulta({ ver: v })} />
          </MasFiltros>
        </div>
        <div className="sin-barra -mx-3 flex gap-1.5 overflow-x-auto px-3 md:gap-1" role="group" aria-label="Ver">
          {VISTAS.map(([v, nombre, cuenta]) => {
            const n = datos?.cuentas[cuenta];
            return (
              <button key={v} type="button" aria-pressed={ver === v} onClick={() => ponerConsulta({ ver: v || null })} className="flex h-(--alto-xs) shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs md:px-2 font-medium text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary/30 aria-pressed:bg-primary/12 aria-pressed:text-primary">
                {nombre}{v !== "" && n !== undefined && n > 0 && <span className="tabular-nums">{conComas(n)}</span>}
              </button>
            );
          })}
        </div>
        {error && <Aviso tono="error">{error}</Aviso>}
      </div>
      <div className="min-h-0 flex-1 border-t md:overflow-y-auto" aria-busy={cargando}>
        {!datos && !error && <div className="grid gap-4 p-3" role="status" aria-label="Cargando">{[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="flex gap-3"><Skeleton className="size-10 rounded-full" /><div className="grid flex-1 gap-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3" /></div></div>)}</div>}
        {datos?.filas.length === 0 && (filtrado
          ? <Vacio icono={<MessagesSquareIcon />} titulo="Ninguna conversación coincide" accion={<Button variant="outline" onClick={limpiar}>Ver todas</Button>} />
          : numeros?.length === 0
            ? <Vacio icono={<MessagesSquareIcon />} titulo="Conecta un número para empezar" accion={<Enlace a="/numeros" className={buttonVariants()}>Ir a Números</Enlace>}>Aquí llega lo que la gente le escriba, y aquí mismo se contesta.</Vacio>
            : <Vacio icono={<MessagesSquareIcon />} titulo="Todavía no llega ningún mensaje">Aparecen solos cuando alguien le escribe a un número conectado.</Vacio>)}
        <ul className="divide-y">
          {datos?.filas.map((f) => <Renglon key={`${f.numero_id}/${f.telefono}`} f={f} actual={abierto === `${f.numero_id}/${f.telefono}`} filtros={filtros} etiquetas={etiquetas} varios={(numeros?.length ?? 0) > 1} />)}
        </ul>
        {datos && datos.total > datos.filas.length && <div className="p-3"><Button variant="outline" className="w-full" disabled={cargando} onClick={() => setCuantos((n) => Math.min(500, n + 60))}>Ver más</Button></div>}
      </div>
      {datos && datos.total > 0 && <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-sm text-muted-foreground tabular-nums max-md:hidden"><span>{conComas(datos.total)} {datos.total === 1 ? "conversación" : "conversaciones"}</span><DescargarCsv ruta={`/chats/exportar?${filtros}`} /></div>}
    </section>
  );
}
const camino = () => location.pathname;

/** La lista es angosta también en la computadora: sus filtros siempre van detrás de un botón. */
const MasFiltros = (p: { activos: number; alLimpiar: () => void; children: React.ReactNode }) => <Filtros siempreJuntos {...p} />;

function Renglon({ f, actual, filtros, etiquetas, varios }: { f: FilaDeChat; actual: boolean; filtros: string; etiquetas: Etiqueta[]; varios: boolean }) {
  const suyas = etiquetas.filter((e) => f.etiquetas.includes(e.id));
  return (
    <li>
      <Enlace
        a={`/chats/${f.numero_id}/${encodeURIComponent(f.telefono)}${filtros ? `?${filtros}` : ""}`} aria-current={actual ? "true" : undefined}
        className="flex gap-3 px-3 py-[calc(var(--fila)+0.25rem)] outline-none hover:bg-muted/60 focus-visible:bg-muted aria-[current]:bg-primary/10"
      >
        <Avatar nombre={f.nombre ? titulo(f.nombre) : null} telefono={f.telefono} />
        <span className="min-w-0 flex-1 text-sm">
          <span className="flex items-baseline gap-2"><span className={cn("min-w-0 flex-1 truncate", f.sin_leer > 0 ? "font-semibold" : "font-medium")}>{f.nombre ? titulo(f.nombre) : telefono(f.telefono)}</span><span className={cn("shrink-0 text-xs tabular-nums", f.sin_leer > 0 ? "font-medium text-primary" : "text-muted-foreground")}>{momento(f.ultimo_en)}</span></span>
          <span className="mt-0.5 flex items-center gap-1.5">
            {!f.entra && <Palomitas estado={f.estado} />}
            <span className={cn("min-w-0 flex-1 truncate", f.sin_leer > 0 ? "text-foreground" : "text-muted-foreground")}>{contenido(f).replace(/\s+/g, " ")}</span>
            {f.baja && <BanIcon aria-label="No contactar" className="size-3.5 shrink-0 text-destructive" />}
            {f.sin_leer > 0 && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums"><span className="sr-only">Sin leer: </span>{f.sin_leer}</span>}
          </span>
          {(f.nivel || suyas.length > 0 || varios) && (
            <span className="mt-1.5 flex min-w-0 items-center gap-1.5 overflow-hidden">
              {f.nivel && <EtiquetaNivel nivel={f.nivel} />}
              {suyas.slice(0, 2).map((e) => <Marca key={e.id} e={e} />)}
              {suyas.length > 2 && <span className="text-xs text-muted-foreground">+{suyas.length - 2}</span>}
              {varios && <span className="ml-auto truncate text-xs text-muted-foreground">{f.numero}</span>}
            </span>
          )}
        </span>
      </Enlace>
    </li>
  );
}
