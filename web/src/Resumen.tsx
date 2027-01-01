import { ArrowRightIcon, RefreshCwIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "./api";
import { mensajeDe, useEstado, usePermiso } from "./estado";
import { diaCalendario, fechaHora, numero } from "./formato";
import { Pagina } from "./piezas";
import { GRUPOS, MOTIVOS, TURNOS } from "./reglas-texto";
import { Enlace } from "./ruta";
import { Avisos } from "./Seleccion";

const MENSAJES_DEL_PLAN = 65_000;

export function Resumen() {
  const { seleccion, calculando, refrescarSeleccion } = useEstado();
  const { admin } = usePermiso();
  const [pidiendo, setPidiendo] = useState(false);
  const estado = seleccion!;
  const c = estado.calculo!;
  const r = c.resumen;
  const porDia = c.ajustes.por_dia;
  const fuera = Object.values(r.motivos).reduce((a, n) => a + n, 0);
  const telefonos = r.enFila + fuera;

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

  return (
    <Pagina
      titulo="Resumen"
      acciones={admin && <Button variant="outline" disabled={calculando || pidiendo} onClick={() => void calcular()}><RefreshCwIcon data-icon="inline-start" />Volver a calcular</Button>}
    >
      <Avisos />
      <p className="text-sm text-muted-foreground">
        De {numero(r.contactos)} contactos de Limenka salen {numero(telefonos)} teléfonos distintos. Es una simulación: esta app todavía no envía mensajes.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        {estado.lista && <Cifra a="/seleccion/lista" titulo={`Lista del ${diaCalendario(estado.lista.dia)}`} valor={estado.lista.total}>Los siguientes en recibir mensaje</Cifra>}
        <Cifra a="/seleccion/fila" titulo="En la fila" valor={r.enFila}>{numero(Math.ceil(r.enFila / porDia))} días hábiles a {numero(porDia)} por día</Cifra>
        <Cifra a="/seleccion/fuera" titulo="Quedan fuera" valor={fuera}>{telefonos ? Math.round((fuera / telefonos) * 100) : 0}% de los teléfonos</Cifra>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Orden />
        <Exclusiones total={fuera} />
      </div>
      <p className="text-xs text-muted-foreground">Calculado el {fechaHora(c.terminado_en)}.</p>
    </Pagina>
  );
}

function Cifra({ a, titulo, valor, children }: { a: string; titulo: string; valor: number; children: ReactNode }) {
  return (
    <Card className="relative transition-colors has-[a:hover]:bg-muted/40 has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50">
      <CardHeader>
        <CardDescription>
          <Enlace a={a} className="flex items-center justify-between gap-2 outline-none after:absolute after:inset-0">{titulo}<ArrowRightIcon aria-hidden className="size-4 shrink-0" /></Enlace>
        </CardDescription>
        <p className="text-3xl font-semibold tracking-tight">{numero(valor)}</p>
      </CardHeader>
      <CardContent className="text-muted-foreground">{children}</CardContent>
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
