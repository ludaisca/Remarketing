import { ArrowRightIcon, CheckIcon, MessagesSquareIcon, RefreshCwIcon } from "lucide-react";
import { cn } from "cn";
import { useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "./api";
import { mensajeDe, useEstado, useLectura, usePermiso } from "./estado";
import { cuantos, diaCalendario, diaLargo, fechaHora, numero } from "./formato";
import { Aviso, Pagina } from "./piezas";
import { GRUPOS, MOTIVOS, TURNOS } from "./reglas-texto";
import { Enlace } from "./ruta";
import { Avisos } from "./Seleccion";

const MENSAJES_DEL_PLAN = 65_000;
const CASOS = 100;
interface Dia { dia: string; llegaron: number; contestados: number }
interface Datos { numeros: number; equipos: number; ia: boolean; copys: number; plantillas: number; revisados: number; dias: Dia[] }

export function Inicio() {
  const { seleccion, errorSeleccion, calculando, refrescarSeleccion, pulso } = useEstado();
  const { admin } = usePermiso();
  const { datos } = useLectura<Datos>(`/inicio?sello=${pulso?.sello ?? ""}`);
  const [pidiendo, setPidiendo] = useState(false);

  async function calcular() {
    setPidiendo(true);
    try {
      await api("/seleccion/calcular", { metodo: "POST" });
      await refrescarSeleccion();
    } catch (e) {
      toast.error(mensajeDe(e, "No se pudo calcular."));
    } finally {
      setPidiendo(false);
    }
  }

  const c = seleccion?.calculo;
  return (
    <Pagina titulo="Inicio">
      {!seleccion && (errorSeleccion ? <Aviso tono="error">{errorSeleccion}</Aviso> : <div className="grid gap-4 lg:grid-cols-3" role="status" aria-label="Cargando"><Skeleton className="h-60 rounded-xl lg:col-span-2" /><Skeleton className="h-60 rounded-xl" /></div>)}
      <Avisos />
      {seleccion && (
        // En la computadora son dos columnas; en el teléfono, una sola con su propio orden.
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <div className="grid gap-4 max-lg:contents lg:col-span-2">
            {c ? <ListaDeHoy /> : !calculando && (
              <Card>
                <CardHeader><CardTitle><h2 className="text-lg">Todavía no hay una lista</h2></CardTitle><CardDescription>Se calcula sola cuando termina una descarga de Limenka.</CardDescription></CardHeader>
                <CardFooter><Enlace a="/descargas" className={buttonVariants()}>Ir a Descargas</Enlace></CardFooter>
              </Card>
            )}
            {datos && datos.numeros > 0 && <ChatsDeHoy dias={datos.dias} />}
            {c && <div className="max-lg:order-2"><Orden /></div>}
          </div>
          <div className="grid gap-4 max-lg:contents">
            {datos && <div className="max-lg:order-1"><Pendientes d={datos} /></div>}
            {c && <div className="max-lg:order-3"><Exclusiones total={Object.values(c.resumen.motivos).reduce((a, n) => a + n, 0)} /></div>}
          </div>
        </div>
      )}
      {c && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
          <p>Calculado el {fechaHora(c.terminado_en)} con {numero(c.resumen.contactos)} contactos de Limenka.</p>
          {admin && <Button variant="outline" size="sm" disabled={calculando || pidiendo} onClick={() => void calcular()}><RefreshCwIcon data-icon="inline-start" className={cn(calculando && "animate-spin")} />{calculando ? "Calculando…" : "Volver a calcular"}</Button>}
        </div>
      )}
    </Pagina>
  );
}

function ListaDeHoy() {
  const { lista, calculo } = useEstado().seleccion!;
  const { enFila, motivos } = calculo!.resumen;
  const porDia = calculo!.ajustes.por_dia;
  const fuera = Object.values(motivos).reduce((a, n) => a + n, 0);
  const total = enFila + fuera;
  const cifra = "grid content-start gap-0.5 rounded-lg p-3 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";
  return (
    <Card>
      <CardHeader className="relative">
        <Enlace a="/seleccion/lista" className={cn(buttonVariants(), "absolute top-0 right-(--card-spacing) max-sm:hidden")}>Ver la lista<ArrowRightIcon data-icon="inline-end" /></Enlace>
        <CardDescription>{lista ? `Lista del ${diaLargo(lista.dia)}` : "Lista del día"}</CardDescription>
        <p className="text-5xl font-semibold tracking-tight tabular-nums">{numero(lista?.total ?? 0)}</p>
        <p className="text-muted-foreground">personas serían las siguientes en recibir un mensaje</p>
      </CardHeader>
      <CardContent className="grid gap-4">
        <Enlace a="/seleccion/lista" className={cn(buttonVariants(), "sm:hidden")}>Ver la lista<ArrowRightIcon data-icon="inline-end" /></Enlace>
        <div aria-hidden className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"><span className="bg-primary" style={{ width: `${total ? (enFila / total) * 100 : 0}%` }} /><span className="flex-1 bg-muted-foreground/25" /></div>
        <div className="-mx-3 -mb-3 grid grid-cols-2">
          <Enlace a="/seleccion/fila" className={cifra}><span className="flex items-center gap-2 text-muted-foreground"><span aria-hidden className="size-2 rounded-full bg-primary" />En la fila</span><span className="text-xl font-semibold tabular-nums">{numero(enFila)}</span><span className="text-xs text-muted-foreground">{numero(Math.ceil(enFila / porDia))} días hábiles, a {numero(porDia)}</span></Enlace>
          <Enlace a="/seleccion/fuera" className={cifra}><span className="flex items-center gap-2 text-muted-foreground"><span aria-hidden className="size-2 rounded-full bg-muted-foreground/40" />Quedan fuera</span><span className="text-xl font-semibold tabular-nums">{numero(fuera)}</span><span className="text-xs text-muted-foreground">{total ? Math.round((fuera / total) * 100) : 0}% de los teléfonos</span></Enlace>
        </div>
      </CardContent>
    </Card>
  );
}

/** Lo que falta para mandar la primera campaña, leído del estado real de la app. */
function Pendientes({ d }: { d: Datos }) {
  const { admin } = usePermiso();
  const pasos: { hecho: boolean; titulo: string; detalle: string; a: string; soloAdmin?: boolean }[] = [
    { hecho: d.numeros > 0, titulo: "Conectar un número", detalle: d.numeros ? cuantos(d.numeros, "conectado", "conectados") : "Con tu app de Meta", a: "/numeros" },
    { hecho: d.equipos > 0, titulo: "Agregar equipos", detalle: d.equipos ? `${cuantos(d.equipos, "equipo", "equipos")} con sus datos` : "Precio, fotos y lo que se puede decir", a: "/equipos" },
    { hecho: d.ia, titulo: "Poner la llave de Google", detalle: d.ia ? "La IA está conectada" : "Para escribir mensajes y hacer artes", a: "/ia", soloAdmin: true },
    { hecho: d.revisados >= CASOS, titulo: "Revisar 100 casos a mano", detalle: d.revisados >= CASOS ? "Muestra completa" : `${d.revisados} de ${CASOS} en la muestra más avanzada`, a: "/seleccion/revision" },
    { hecho: d.plantillas > 0, titulo: "Tener un mensaje aprobado", detalle: d.plantillas ? cuantos(d.plantillas, "plantilla aprobada", "plantillas aprobadas") : d.copys ? `${cuantos(d.copys, "copy escrito", "copys escritos")}, falta que Meta apruebe uno` : "Se escribe en Copys y lo aprueba Meta", a: "/copys" },
  ];
  const hechos = pasos.filter((p) => p.hecho).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>Antes del primer envío</h2></CardTitle>
        <CardDescription>{hechos === pasos.length ? "Todo listo. Falta encender los envíos, que es la siguiente etapa." : `${hechos} de ${pasos.length} listos`}</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="-mx-2 -mb-2 grid">
          {pasos.map((p) => {
            const cuerpo = (
              <>
                <span aria-hidden className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border", p.hecho ? "border-transparent bg-primary text-primary-foreground" : "border-muted-foreground/50")}>{p.hecho && <CheckIcon className="size-3.5" />}</span>
                <span className="min-w-0 flex-1 leading-snug"><span className={cn("block font-medium", p.hecho && "text-muted-foreground")}>{p.titulo}<span className="sr-only">{p.hecho ? ", listo" : ", pendiente"}</span></span><span className="block text-xs text-muted-foreground tabular-nums">{p.detalle}</span></span>
              </>
            );
            const clase = "flex items-center gap-3 rounded-lg px-2 py-2";
            return <li key={p.a}>{p.soloAdmin && !admin ? <div className={clase}>{cuerpo}</div> : <Enlace a={p.a} className={cn(clase, "outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50")}>{cuerpo}<ArrowRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" /></Enlace>}</li>;
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

function ChatsDeHoy({ dias }: { dias: Dia[] }) {
  const sinLeer = useEstado().pulso?.sin_leer ?? 0;
  const mayor = Math.max(1, ...dias.flatMap((d) => [d.llegaron, d.contestados]));
  const hubo = dias.some((d) => d.llegaron || d.contestados);
  const barra = (n: number, clase: string) => <span className={cn("w-1/2 max-w-3 rounded-t-sm", clase, n > 0 && "min-h-1")} style={{ height: `${(n / mayor) * 100}%` }} />;
  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>Chats</h2></CardTitle>
        <CardDescription>{sinLeer ? `${cuantos(sinLeer, "conversación", "conversaciones")} sin leer` : "Todo leído"}</CardDescription>
        <CardAction><Enlace a={sinLeer ? "/chats?ver=sin_leer" : "/chats"} className={buttonVariants({ variant: sinLeer ? "default" : "outline" })}><MessagesSquareIcon data-icon="inline-start" />{sinLeer ? "Atender" : "Abrir"}</Enlace></CardAction>
      </CardHeader>
      {hubo && (
        <CardContent className="grid gap-3">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-xs bg-primary" />Mensajes que llegaron</span><span className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-xs bg-muted-foreground/45" />Los que contestaste</span><span className="ml-auto">Últimos 14 días</span></div>
          <div className="flex h-28 border-b" role="img" aria-label={`Mensajes de los últimos 14 días. Llegaron ${dias.reduce((a, d) => a + d.llegaron, 0)} y se contestaron ${dias.reduce((a, d) => a + d.contestados, 0)}.`}>
            {dias.map((d) => (
              <Tooltip key={d.dia}>
                <TooltipTrigger render={<span className="flex h-full flex-1 items-end justify-center gap-0.5 rounded-t-md px-0.5 sm:px-1.5 hover:bg-muted" />}>{barra(d.llegaron, "bg-primary")}{barra(d.contestados, "bg-muted-foreground/45")}</TooltipTrigger>
                <TooltipContent><span className="tabular-nums">{diaCalendario(d.dia)}: llegaron {d.llegaron}, contestaste {d.contestados}</span></TooltipContent>
              </Tooltip>
            ))}
          </div>
          <div aria-hidden className="-mt-1.5 flex justify-between text-xs text-muted-foreground tabular-nums"><span>{diaCalendario(dias[0]!.dia).slice(0, -5)}</span><span>Hoy</span></div>
        </CardContent>
      )}
    </Card>
  );
}

/** Cada turno ocupa el tramo de la fila que le toca, de izquierda a derecha. */
function Orden() {
  const c = useEstado().seleccion!.calculo!;
  const { enFila, adelantados, turnos } = c.resumen;
  const porDia = c.ajustes.por_dia;
  let antes = 0;
  const grupos = [
    ...(adelantados ? [{ clave: "adelantados", turno: 0, nombre: `Equipos adelantados: ${c.ajustes.enfoque.join(", ")}`, n: adelantados }] : []),
    ...Object.entries(turnos).map(([t, n]) => ({ clave: t, turno: Number(t), nombre: TURNOS[Number(t)]!, n })).sort((a, b) => a.turno - b.turno),
  ].map((g) => {
    const desde = antes;
    antes += g.n;
    const [primero, ultimo] = [Math.floor(desde / porDia) + 1, Math.ceil(antes / porDia)];
    return { ...g, desde, dias: primero === ultimo ? `día ${primero}` : `días ${primero} a ${ultimo}` };
  });
  const limite = enFila > MENSAJES_DEL_PLAN ? grupos.filter((g) => g.desde < MENSAJES_DEL_PLAN).at(-1) : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>En qué orden saldrían</h2></CardTitle>
        <CardDescription>A {numero(porDia)} por día hábil</CardDescription>
      </CardHeader>
      <CardContent className="@container">
        <ol className="grid gap-4">
          {grupos.map((g) => (
            <li key={g.clave} className="grid gap-1.5">
              <div className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate">
                  {g.turno ? <Enlace a={`/seleccion/fila?turno=${g.turno}`} className="rounded-sm underline-offset-4 hover:underline">{g.turno}. {g.nombre}</Enlace> : g.nombre}
                </span>
                <span className="hidden text-xs text-muted-foreground tabular-nums @sm:inline">{g.dias}</span>
                <span className="w-14 text-right font-medium tabular-nums">{numero(g.n)}</span>
              </div>
              <div aria-hidden className="relative h-2 rounded-full bg-muted">
                <div className="absolute inset-y-0 min-w-1 rounded-full bg-primary" style={{ left: `${(g.desde / enFila) * 100}%`, width: `${(g.n / enFila) * 100}%` }} />
                {limite && <div className="absolute -inset-y-1 border-l-[1.5px] border-dashed border-muted-foreground" style={{ left: `${(MENSAJES_DEL_PLAN / enFila) * 100}%` }} />}
              </div>
              <span className="text-xs text-muted-foreground tabular-nums @sm:hidden">{g.dias}</span>
            </li>
          ))}
        </ol>
      </CardContent>
      {limite && (
        <CardFooter className="text-muted-foreground">
          La línea punteada marca los {numero(MENSAJES_DEL_PLAN)} mensajes del plan: alcanzan hasta {limite.nombre.toLowerCase()}.
        </CardFooter>
      )}
    </Card>
  );
}

function Exclusiones({ total }: { total: number }) {
  const { motivos } = useEstado().seleccion!.calculo!.resumen;
  const mayor = Math.max(1, ...Object.values(motivos));
  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>Por qué quedan fuera</h2></CardTitle>
        <CardDescription>Cada teléfono cuenta una vez, en su motivo principal</CardDescription>
      </CardHeader>
      <CardContent className="@container grid gap-5">
        {total === 0 && <p className="text-muted-foreground">Ninguno queda fuera.</p>}
        {GRUPOS.filter((g) => g.motivos.some((m) => motivos[m])).map((g) => (
          <section key={g.titulo} className="grid gap-2">
            <h3 className="flex justify-between gap-2 font-medium"><span>{g.titulo}</span><span className="tabular-nums">{numero(g.motivos.reduce((a, m) => a + (motivos[m] ?? 0), 0))}</span></h3>
            <ul className="grid gap-1">
              {g.motivos.filter((m) => motivos[m]).sort((a, b) => motivos[b]! - motivos[a]!).map((m) => (
                <li key={m} className="grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-3 @md:grid-cols-[minmax(0,1fr)_minmax(3rem,8rem)_3.5rem]">
                  <Enlace a={`/seleccion/fuera?motivo=${m}`} className="truncate rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{MOTIVOS[m]}</Enlace>
                  <span aria-hidden className="hidden h-2 min-w-0.5 rounded-r-sm @md:block bg-muted-foreground/40" style={{ width: `${(motivos[m]! / mayor) * 100}%` }} />
                  <span className="text-right tabular-nums">{numero(motivos[m]!)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
