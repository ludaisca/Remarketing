import { ArrowRightIcon, ChartNoAxesColumnIcon } from "lucide-react";
import { cn } from "cn";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { enPorciento, porcentaje } from "../envios/comun";
import { useLectura, usePermiso } from "../estado";
import { FiltroFechas } from "../fechas";
import { cuantos, diaCalendario, diaLargo, numero } from "../formato";
import { Aviso, Filtros, Pagina, Vacio } from "../piezas";
import { Enlace, ponerConsulta, useRuta } from "../ruta";
import type { Cifras, Medida, Resumen as Datos } from "./comun";

const enlace = "rounded-sm font-medium text-primary underline-offset-4 hover:underline";

export function Resumen() {
  const { consulta } = useRuta();
  const desde = consulta.get("desde") ?? "";
  const hasta = consulta.get("hasta") ?? "";
  const periodo = new URLSearchParams({ ...(desde && { desde }), ...(hasta && { hasta }) }).toString();
  const { datos: d, error } = useLectura<Datos>(`/resultados?${periodo}`);
  if (!d) return <Pagina titulo="Resumen">{error ? <Aviso tono="error">{error}</Aviso> : <div className="grid gap-4" role="status" aria-label="Cargando"><Skeleton className="h-80 rounded-xl" /><Skeleton className="h-52 rounded-xl" /></div>}</Pagina>;
  return (
    <Pagina titulo="Resumen">
      {error && <Aviso tono="error">{error}</Aviso>}
      {!d.primero ? (
        <Vacio icono={<ChartNoAxesColumnIcon />} titulo="Todavía no hay resultados" accion={<Enlace a="/envios/hoy" className={buttonVariants({ variant: "outline" })}>Ir a Envíos</Enlace>}>
          Cuando salgan los primeros mensajes, aquí se verá cuántos se entregaron, quién respondió, quién cotizó y quién compró.
        </Vacio>
      ) : (
        <>
          <Filtros activos={desde || hasta ? 1 : 0} alLimpiar={() => ponerConsulta({ desde: null, hasta: null })}>
            <FiltroFechas titulo="Día en que se mandó" desde={desde} hasta={hasta} hoy={d.hoy} alCambiar={(a, b) => ponerConsulta({ desde: a, hasta: b })} />
          </Filtros>
          {d.total.intentos === 0 ? <Vacio icono={<ChartNoAxesColumnIcon />} titulo="En esos días no se mandó nada" /> : (
            <div className="grid items-start gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2"><Embudo d={d} periodo={periodo} /></div>
              <div className="grid gap-4"><Atencion t={d.total} /><Problemas t={d.total} periodo={periodo} /></div>
            </div>
          )}
        </>
      )}
      <Sirve d={d} />
    </Pagina>
  );
}

/** Cada paso es una parte de los mensajes mandados. Al elegir uno se ve quiénes son. */
function Embudo({ d, periodo }: { d: Datos; periodo: string }) {
  const { total: t } = d;
  const plazo = (listos: number, dias: number) => {
    const faltan = t.entregados - listos;
    return faltan <= 0 ? undefined : `${listos ? `${cuantos(faltan, "mensaje todavía no cumple", "mensajes todavía no cumplen")}` : "Ningún mensaje cumple todavía"} ${dias} días: puede subir.`;
  };
  const pasos: { nombre: string; n: number; de?: [parte: number, todo: number]; resultado?: string; nota?: ReactNode }[] = [
    { nombre: "Mandados", n: t.mandados },
    { nombre: "Entregados", n: t.entregados, de: [t.entregados, t.mandados], resultado: "entregado" },
    { nombre: "Leídos", n: t.leidos, de: [t.leidos, t.entregados], resultado: "leido" },
    { nombre: "Respondieron", n: t.respondieron, de: [t.respondieron, t.entregados], resultado: "respondio" },
    ...(d.midiendo || t.interesados ? [{
      nombre: "Interesados", n: t.interesados, de: [t.medidos_interesados, t.medidos] as [number, number], resultado: "interesado", nota: !d.midiendo ? "La IA ya no está leyendo los chats." : t.medidos < t.entregados ? "Solo se miden los mensajes desde que la IA lee los chats." : undefined,
    }] : []),
    { nombre: "Cotizaron en 30 días", n: t.cotizaron, de: [t.listos_cotizaron, t.listos_cotizar], resultado: "cotizo", nota: plazo(t.listos_cotizar, 30) },
    { nombre: "Compraron en 60 días", n: t.compraron, de: [t.listos_compraron, t.listos_comprar], resultado: "compro", nota: plazo(t.listos_comprar, 60) },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>Del mensaje a la venta</h2></CardTitle>
        <CardDescription>El porcentaje es de los que recibieron el mensaje. Elige un renglón para ver quiénes son.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="-mx-2 grid gap-0.5">
          {pasos.map((p) => {
            const contenido = (
              <>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{p.nombre}</span>
                  <span className="tabular-nums"><span className="text-base font-semibold">{numero(p.n)}</span><span className="ml-2 inline-block min-w-11 text-right text-muted-foreground">{p.de && porcentaje(...p.de)}</span></span>
                </span>
                <span aria-hidden className="mt-1.5 block h-2 rounded-r-sm bg-muted"><span className="block h-full rounded-r-sm bg-primary" style={{ width: `${t.mandados ? (p.n / t.mandados) * 100 : 0}%`, minWidth: p.n ? 3 : 0 }} /></span>
                {p.nota && <span className="mt-1 block text-xs text-muted-foreground tabular-nums">{p.nota}</span>}
              </>
            );
            const clase = "block rounded-lg px-2 py-2 text-sm";
            return <li key={p.nombre}>{p.resultado && p.n > 0 ? <Enlace a={`/envios/historial?resultado=${p.resultado}${periodo && `&${periodo}`}`} className={cn(clase, "outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50")}>{contenido}</Enlace> : <div className={clase}>{contenido}</div>}</li>;
          })}
        </ul>
        <div className="mt-3 grid gap-1 border-t pt-3 text-xs text-muted-foreground">
          <p>Se unen por teléfono con Limenka{d.datos_hasta && `, que tiene datos al ${diaCalendario(d.datos_hasta)}`}. Limenka no manda importes: aquí se cuentan ventas, no pesos.</p>
          {!d.midiendo && !t.interesados && <p>Para saber cuántos están interesados, la IA tiene que leer los chats. Un administrador la enciende en <Enlace a="/ia" className={enlace}>Inteligencia artificial</Enlace>.</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function Atencion({ t }: { t: Cifras }) {
  const vencidas = t.por_atender - t.en_plazo;
  return (
    <Card>
      <CardHeader><CardTitle><h2>Contestar en 24 horas</h2></CardTitle></CardHeader>
      <CardContent className="grid gap-2 text-sm">
        {!t.por_atender ? <p className="text-muted-foreground">Nadie ha respondido todavía.</p> : (
          <>
            {vencidas > 0 && (
              <>
                <p><span className="text-3xl font-semibold tracking-tight tabular-nums">{porcentaje(t.a_tiempo, vencidas)}</span></p>
                <Progress value={(t.a_tiempo / vencidas) * 100} aria-label="Respuestas atendidas en 24 horas" />
                <p className="text-muted-foreground tabular-nums">A {numero(t.a_tiempo)} de {cuantos(vencidas, "persona que escribió le", "personas que escribieron les")} contestó alguien del equipo a tiempo.</p>
              </>
            )}
            {t.en_plazo > 0 && <p className="tabular-nums">{cuantos(t.en_plazo, "respuesta todavía está", "respuestas todavía están")} en plazo.</p>}
            <Enlace a="/chats" className={cn(enlace, "inline-flex items-center gap-1 justify-self-start")}>Ir a Chats<ArrowRightIcon aria-hidden className="size-3.5" /></Enlace>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Problemas({ t, periodo }: { t: Cifras; periodo: string }) {
  const fila = (nombre: string, n: number, todo: number, resultado: string) => {
    const dentro = <><span>{nombre}</span><span className="tabular-nums"><span className="font-semibold">{numero(n)}</span><span className="ml-2 inline-block min-w-11 text-right text-muted-foreground">{porcentaje(n, todo)}</span></span></>;
    const clase = "flex items-baseline justify-between gap-3 rounded-lg px-2 py-1.5";
    return <li>{n ? <Enlace a={`/envios/historial?resultado=${resultado}${periodo && `&${periodo}`}`} className={cn(clase, "outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50")}>{dentro}</Enlace> : <div className={clase}>{dentro}</div>}</li>;
  };
  return (
    <Card>
      <CardHeader><CardTitle><h2>Lo que hay que cuidar</h2></CardTitle></CardHeader>
      <CardContent className="text-sm">
        <ul className="-mx-2">{fila("No se entregaron", t.fallidos, t.intentos, "fallido")}{fila("Pidieron la baja", t.bajas, t.entregados, "baja")}</ul>
        <p className="mt-2 text-xs text-muted-foreground">WhatsApp no avisa quién bloquea o reporta un número. Lo que sí se nota es su calidad, que está en <Enlace a="/envios/hoy" className={enlace}>Envíos</Enlace>.</p>
      </CardContent>
    </Card>
  );
}

/** Con mensaje contra sin mensaje: la única forma de saber si habrían comprado de todos modos. */
function Sirve({ d: { grupo: g } }: { d: Datos }) {
  const { admin } = usePermiso();
  const medidas: [string, string, Medida][] = [["Cotizaron", "cotizan", g.cotizaron], ["Compraron", "compran", g.compraron]];
  const conDatos = medidas.filter(([, , m]) => m.con.n > 0 && m.sin.n > 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>¿Sirve escribirles?</h2></CardTitle>
        <CardDescription>
          {g.porcentaje > 0 || g.desde ? "Algunas personas cotizan y compran aunque nadie les escriba. Por eso a unas cuantas de la lista, elegidas al azar, no se les manda nada: así se ve qué cambia por el mensaje." : "La comparación está apagada: se le escribe a toda la lista."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 text-sm">
        {g.porcentaje === 0 && !g.desde && <p className="text-muted-foreground">Sin un grupo sin mensaje no se puede saber cuántos habrían comprado de todos modos.{admin && <> Se enciende en <Enlace a="/envios/hoy" className={enlace}>Envíos</Enlace>, en el botón Ajustes.</>}</p>}
        {g.porcentaje > 0 && !g.desde && <p>Cuando empiecen los envíos, {g.porcentaje} de cada 100 personas se quedarán {g.dias} días sin mensaje. La primera comparación sale 30 días después.</p>}
        {g.desde && (
          <p className="tabular-nums">
            Desde el {diaLargo(g.desde)}: {cuantos(g.con, "persona con mensaje", "personas con mensaje")} y {cuantos(g.sin, "sin mensaje", "sin mensaje")}.{g.porcentaje === 0 && " Ya no entra nadie más al grupo."}
            {!conDatos.length && g.cotizaron.primera && <> Hay que esperar 30 días para ver quién cotiza: la primera comparación sale el <span className="font-medium">{diaLargo(g.cotizaron.primera)}</span>.</>}
          </p>
        )}
        {conDatos.length > 0 && (
          <div className="grid gap-6 md:grid-cols-2">
            {medidas.map(([nombre, verbo, m]) => (
              <section key={nombre} className="grid content-start gap-3">
                <h3 className="font-medium">{nombre} en {m.plazo} días</h3>
                {m.con.n > 0 && m.sin.n > 0 ? <Par m={m} verbo={verbo} /> : <p className="text-muted-foreground">La primera comparación sale el {m.primera && diaLargo(m.primera)}.</p>}
              </section>
            ))}
          </div>
        )}
        {conDatos.length > 0 && <p className="border-t pt-3 text-xs text-muted-foreground">Aquí cuentan también los mensajes que no se entregaron: del otro lado hay teléfonos igual de malos, y no se sabe cuáles son. Por eso no coincide exacto con el porcentaje de arriba.</p>}
      </CardContent>
    </Card>
  );
}

function Par({ m, verbo }: { m: Medida; verbo: string }) {
  const tasa = (p: { x: number; n: number }) => p.x / p.n;
  const tope = Math.max(tasa(m.con), tasa(m.sin)) || 1;
  const mil = (t: number) => Math.round(Math.abs(t) * 1000);
  const [menos, mas] = [mil(m.diferencia.desde), mil(m.diferencia.hasta)].sort((a, b) => a - b) as [number, number];
  const entre = menos === mas ? `unas ${numero(mas)}` : `entre ${numero(Math.max(1, menos))} y ${numero(mas)}`;
  const conclusion = {
    pocos: "Todavía son muy pocos casos para sacar una conclusión.",
    parejo: `No se nota una diferencia clara: puede ser casualidad.`,
    arriba: `El mensaje sí sirve: de cada 1,000 personas a las que se les escribe, ${entre} ${verbo} gracias a él.`,
    abajo: `Van peor los que reciben mensaje: de cada 1,000, ${entre} menos ${verbo}. Conviene revisar qué se les manda.`,
  }[m.veredicto];
  return (
    <>
      <dl className="grid gap-2">
        {([["Con mensaje", m.con, "bg-primary"], ["Sin mensaje", m.sin, "bg-muted-foreground/60"]] as const).map(([nombre, p, color]) => (
          <div key={nombre} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[6rem_1fr_auto]">
            <dt>{nombre}</dt>
            <dd aria-hidden className="h-4 max-sm:order-3 max-sm:col-span-2 max-sm:h-3"><span className={cn("block h-full rounded-r-sm", color)} style={{ width: `${(tasa(p) / tope) * 100}%`, minWidth: 2 }} /></dd>
            <dd className="text-right tabular-nums"><span className="font-semibold">{enPorciento(tasa(p))}</span><span className="ml-2 inline-block sm:min-w-24 text-xs text-muted-foreground">{numero(p.x)} de {numero(p.n)}</span></dd>
          </div>
        ))}
      </dl>
      <p className={cn(m.veredicto === "pocos" || m.veredicto === "parejo" ? "text-muted-foreground" : "font-medium")}>{conclusion}</p>
    </>
  );
}
