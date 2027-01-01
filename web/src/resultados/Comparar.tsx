import { ScaleIcon } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { enPorciento, porcentaje } from "../envios/comun";
import { useLectura } from "../estado";
import { FiltroFechas } from "../fechas";
import { diaDe, frase, numero, titulo } from "../formato";
import { SEGMENTO } from "../mensajes/comun";
import { Aviso, Elegir, Estado, Pagina, Vacio } from "../piezas";
import { Enlace, ponerConsulta, useRuta } from "../ruta";
import { calificar, type Comparacion, type Dimension, DIMENSIONES, type Metrica, METRICAS, type Renglon } from "./comun";

const NOMBRE: Record<Dimension, (f: Renglon) => string> = {
  mensaje: (f) => f.nombre ?? "Mensaje borrado", numero: (f) => f.nombre ?? "Número borrado", equipo: (f) => (f.nombre ? frase(f.nombre) : "Sin equipo"), esfera: (f) => (f.nombre ? titulo(f.nombre) : "Sin esfera"),
  tipo: (f) => SEGMENTO[f.nombre as keyof typeof SEGMENTO] ?? frase(f.nombre),
};

/** Lo mismo, separado por mensaje, equipo, número, esfera o tipo de persona. */
export function Comparar() {
  const { consulta } = useRuta();
  const valor = <T extends string>(k: string, entre: Record<T, unknown>, otro: T) => (Object.hasOwn(entre, consulta.get(k) ?? "") ? (consulta.get(k) as T) : otro);
  const por = valor<Dimension>("por", DIMENSIONES, "mensaje");
  const medida = valor<Metrica>("medida", METRICAS, "respondieron");
  const desde = consulta.get("desde") ?? "";
  const hasta = consulta.get("hasta") ?? "";
  const { datos: d, error, cargando } = useLectura<Comparacion>(`/resultados/comparar?${new URLSearchParams({ por, ...(desde && { desde }), ...(hasta && { hasta }) }).toString()}`);
  const opciones = (x: Record<string, string | { nombre: string }>) => Object.entries(x).map(([k, v]): [string, string] => [k, typeof v === "string" ? v : v.nombre]);
  return (
    <Pagina titulo="Qué funciona mejor">
      <div className="grid items-end gap-3 max-sm:grid-cols-2 sm:flex sm:flex-wrap">
        <Field className="sm:w-48"><FieldLabel htmlFor="c-medida">Qué medir</FieldLabel><Elegir id="c-medida" valor={medida} valores={opciones(METRICAS)} alCambiar={(v) => ponerConsulta({ medida: v === "respondieron" ? null : v })} /></Field>
        <Field className="sm:w-48"><FieldLabel htmlFor="c-por">Separado por</FieldLabel><Elegir id="c-por" valor={por} valores={opciones(DIMENSIONES)} alCambiar={(v) => ponerConsulta({ por: v === "mensaje" ? null : v })} /></Field>
        <div className="max-sm:col-span-2 max-sm:[&>button]:w-full max-sm:[&>button]:justify-start"><FiltroFechas titulo="Día en que se mandó" desde={desde} hasta={hasta} hoy={diaDe(Date.now())} alCambiar={(a, b) => ponerConsulta({ desde: a, hasta: b })} /></div>
      </div>
      {error && <Aviso tono="error">{error}</Aviso>}
      {!d ? cargando && <Skeleton className="h-80 rounded-xl" /> : d.filas.length === 0
        ? <Vacio icono={<ScaleIcon />} titulo={desde || hasta ? "En esos días no se mandó nada" : "Todavía no hay nada que comparar"} accion={!desde && !hasta && <Enlace a="/envios/hoy" className={buttonVariants({ variant: "outline" })}>Ir a Envíos</Enlace>}>{!desde && !hasta && "Cuando salgan los primeros mensajes, aquí se verá cuáles funcionan mejor."}</Vacio>
        : <Lista d={d} medida={medida} atenuada={cargando} />}
    </Pagina>
  );
}

function Lista({ d, medida, atenuada }: { d: Comparacion; medida: Metrica; atenuada: boolean }) {
  const { nombre, nota, ...resto } = METRICAS[medida];
  const menosEsMejor = "menosEsMejor" in resto;
  const todos = d.todos[medida];
  const promedio = todos.n ? todos.x / todos.n : 0;
  const dato = (f: Renglon) => f.metricas[medida];
  const claro = (f: Renglon) => dato(f).veredicto !== "pocos";
  const tasa = (f: Renglon) => dato(f).x / dato(f).n;
  // Primero lo que ya se puede comparar, de mayor a menor; después, lo que tiene pocos envíos.
  const filas = [...d.filas].sort((a, b) => Number(claro(b)) - Number(claro(a)) || (claro(a) ? tasa(b) - tasa(a) : dato(b).n - dato(a).n));
  const tope = Math.max(promedio, ...filas.filter(claro).map((f) => dato(f).rango.hasta), ...(filas.some(claro) ? [] : filas.filter((f) => dato(f).n).map(tasa))) * 1.05 || 1;
  const en = (t: number) => `${Math.min(100, (t / tope) * 100)}%`;
  const sinMedir = todos.n === 0;
  return (
    <Card className={cn("transition-opacity", atenuada && "opacity-50")}>
      <CardHeader>
        <CardTitle><h2>{nombre} por {DIMENSIONES[d.por].toLowerCase()}</h2></CardTitle>
        <CardDescription>{nota}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        {sinMedir ? <p className="text-muted-foreground">{medida === "interesados" ? <>La IA todavía no ha leído ninguna respuesta. Un administrador la enciende en <Enlace a="/ia" className="rounded-sm font-medium text-primary underline-offset-4 hover:underline">Inteligencia artificial</Enlace>.</> : medida === "cotizaron" || medida === "compraron" ? "Ningún mensaje ha cumplido el plazo todavía." : "Todavía no se entrega ningún mensaje."}</p> : (
          <>
            <ul className="divide-y">
              {filas.map((f) => {
                const x = dato(f);
                const { tono, texto } = calificar(x.veredicto, menosEsMejor);
                const ver = d.por === "mensaje" || d.por === "numero" ? f.clave && `/envios/historial?${d.por}=${f.clave}` : null;
                const etiqueta = <span className={cn("truncate font-medium", d.por === "mensaje" && "font-mono text-[0.8125rem]")} title={NOMBRE[d.por](f)}>{NOMBRE[d.por](f)}</span>;
                return (
                  <li key={f.clave ?? ""} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-3 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_8rem_9rem]">
                    <div className="flex min-w-0">{ver ? <Enlace a={ver} className="flex min-w-0 rounded-sm underline-offset-4 hover:underline">{etiqueta}</Enlace> : etiqueta}</div>
                    <div
                      aria-hidden className="relative h-5 max-md:order-3 max-md:col-span-2"
                      title={x.n ? `${enPorciento(x.x / x.n)}. Por casualidad podría estar entre ${enPorciento(x.rango.desde)} y ${enPorciento(x.rango.hasta)}.` : undefined}
                    >
                      <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
                      {x.n > 0 && claro(f) && <span className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-primary/25" style={{ left: en(x.rango.desde), right: `calc(100% - ${en(x.rango.hasta)})` }} />}
                      <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-foreground/40" style={{ left: en(promedio) }} />
                      {x.n > 0 && <span className={cn("absolute top-1/2 size-3 -translate-1/2 rounded-full ring-2 ring-card", claro(f) ? "bg-primary" : "bg-muted-foreground/60")} style={{ left: en(x.x / x.n) }} />}
                    </div>
                    <div className="text-right tabular-nums"><span className="font-semibold">{porcentaje(x.x, x.n)}</span><span className="ml-2 text-xs text-muted-foreground md:ml-0 md:block">{numero(x.x)} de {numero(x.n)}</span></div>
                    <div className="max-md:order-4 max-md:col-span-2 md:justify-self-end"><Estado tono={tono}>{texto}</Estado></div>
                  </li>
                );
              })}
            </ul>
            <p className="border-t pt-3 text-xs text-muted-foreground tabular-nums">
              La línea vertical es el promedio: {enPorciento(promedio)}. La franja clara es lo que cada dato podría moverse por pura casualidad. Solo dice «arriba» o «abajo» cuando la diferencia es clara; «aún son pocos» quiere decir que faltan envíos para saberlo.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
