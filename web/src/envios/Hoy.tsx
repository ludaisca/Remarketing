import { ArrowRightIcon, EyeIcon, PauseIcon, PlayIcon, SlidersHorizontalIcon } from "lucide-react";
import { cn } from "cn";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { api } from "../api";
import { useEnvio, useLectura, usePermiso } from "../estado";
import { cuantos, diaCalendario, diaLargo, frase, hora as aQueHora, numero, telefono, titulo } from "../formato";
import { Chat, VistaWhatsApp } from "../mensajes/VistaWhatsApp";
import { SEGMENTO } from "../mensajes/comun";
import { Pasos } from "../Pasos";
import { Aviso, Confirmar, Elegir, Estado, Pagina, type Tono, useUltimo, Ventana } from "../piezas";
import { Enlace } from "../ruta";
import { GRUPO_SIN_MENSAJE } from "../resultados/comun";
import { CALIDAD, conEspacios } from "../whatsapp/comun";
import { CASOS, type Envios, hora, type NumeroQueEnvia, porcentaje, type Siguiente } from "./comun";

type Poner = (d: Envios) => void;

/** Qué está pasando, en una frase, y por qué. */
function decir(d: Envios): { tono: Tono; titulo: string; detalle: ReactNode } {
  const { ajustes: a, lista } = d;
  const horario = `de ${hora(a.hora_desde)} a ${hora(a.hora_hasta)}`;
  switch (d.clave) {
    case "apagado": return a.encendido_en
      ? { tono: "ojo", titulo: "En pausa", detalle: "No sale ningún mensaje hasta que un administrador los encienda otra vez." }
      : { tono: "nada", titulo: "Apagados", detalle: "No sale ningún mensaje hasta que un administrador los encienda." };
    case "no_habil": return { tono: "azul", titulo: "Hoy no se envía", detalle: `No es día hábil.${lista ? ` Sigue la lista del ${diaLargo(lista.dia)}.` : ""}` };
    case "fuera_de_horario": return { tono: "azul", titulo: d.hora < a.hora_desde ? `Empieza a las ${hora(a.hora_desde)}` : "Terminó por hoy", detalle: `Se envía ${horario}, en días hábiles.` };
    case "sin_lista": return { tono: "ojo", titulo: "Hoy no hay lista", detalle: "La lista se hace sola cuando termina la descarga de Limenka." };
    case "datos_viejos": return { tono: "mal", titulo: "Detenido: faltan datos de Limenka", detalle: `Los datos llegan al ${lista?.datos_hasta ? diaCalendario(lista.datos_hasta) : "día de la primera descarga"}. Sin los últimos días no se sabe a quién ya está atendiendo un ejecutivo.` };
    case "sin_numeros": return { tono: "mal", titulo: "Ningún número puede enviar", detalle: "Abajo dice qué le falta a cada uno." };
    case "sin_mensajes": return { tono: "ojo", titulo: "Falta un mensaje para los que siguen", detalle: "Las personas que quedan no tienen un mensaje aprobado que les corresponda." };
    case "terminada": return { tono: "bien", titulo: "Terminó la lista de hoy", detalle: d.sin_cupo ? `Se llegó al tope de los números. Quedaron ${numero(d.sin_cupo)} personas, que conservan su lugar en la fila.` : "Ya no queda nadie por escribirle hoy." };
    case "enviando": return { tono: "bien", titulo: "Enviando", detalle: `Uno a la vez, repartidos ${horario}.` };
  }
}

export function Hoy() {
  const { admin, edita } = usePermiso();
  const { datos: d, error, releer, poner } = useLectura<Envios>("/envios");
  const [ajustando, setAjustando] = useState(false);
  const [abierto, setAbierto] = useState<Siguiente>();
  const visto = useUltimo(abierto);
  const seguido = d?.clave === "enviando";
  useEffect(() => {
    const reloj = setInterval(() => !document.hidden && releer(), seguido ? 10_000 : 60_000);
    return () => clearInterval(reloj);
  }, [seguido, releer]);

  if (!d) return <Pagina titulo="Hoy">{error ? <Aviso tono="error">{error}</Aviso> : <div className="grid gap-4" role="status" aria-label="Cargando"><Skeleton className="h-52 rounded-xl" /><Skeleton className="h-40 rounded-xl" /></div>}</Pagina>;
  const ancho = d.ajustes.encendido ? "lg:col-span-3" : "lg:col-span-2";
  const conNumeros = d.numeros.some((n) => !n.impide);
  return (
    <Pagina titulo="Hoy" acciones={admin && <Button variant="outline" onClick={() => setAjustando(true)}><SlidersHorizontalIcon data-icon="inline-start" />Ajustes</Button>}>
      {error && <Aviso tono="error">{error}</Aviso>}
      <div className="grid items-start gap-4 lg:grid-cols-3 lg:grid-rows-[auto_1fr]">
        <div className={ancho}><Situacion d={d} admin={admin} edita={edita} poner={poner} /></div>
        {!d.ajustes.encendido && <div className="lg:col-start-3 lg:row-span-2 lg:row-start-1"><Antes d={d} /></div>}
        {conNumeros && d.elegidos > 0 && d.faltas.length > 0 && <div className={ancho}><Faltas d={d} /></div>}
      </div>
      {d.numeros.length > 0 && (
        <section className="grid gap-3">
          <h2 className="font-medium">Números</h2>
          <div className="grid gap-4 lg:grid-cols-2">{d.numeros.map((n) => <TarjetaNumero key={n.id} n={n} admin={admin} poner={poner} />)}</div>
        </section>
      )}
      {d.siguientes.length > 0 && <Siguientes d={d} alAbrir={setAbierto} />}
      {d.dias.length > 0 && <Dias d={d} />}
      {admin && <Ajustes key={ajustando ? "a" : "c"} abierta={ajustando} d={d} poner={poner} alCerrar={() => setAjustando(false)} />}
      <Ventana abierta={abierto !== undefined} titulo={titulo(visto?.nombre)} bajada={visto && `${telefono(visto.telefono)} · desde ${visto.numero}`} alCerrar={() => setAbierto(undefined)}>
        {visto && (
          <div className="grid gap-3 text-sm">
            <div className="overflow-hidden rounded-lg"><Chat><VistaWhatsApp cuerpo={visto.texto} botones={visto.botones} imagen={visto.imagen} sinPie={!visto.botones.length} /></Chat></div>
            {!visto.saludo && <p className="text-muted-foreground">En Limenka aparece como «{visto.nombre ?? "sin nombre"}». Como no parece el nombre de una persona, se le saluda como «{d.ajustes.sin_nombre}».</p>}
          </div>
        )}
      </Ventana>
    </Pagina>
  );
}

function Situacion({ d, admin, edita, poner }: { d: Envios; admin: boolean; edita: boolean; poner: Poner }) {
  const { ocupado, error, hacer } = useEnvio();
  const enTelefono = useIsMobile();
  const [preguntando, setPreguntando] = useState(false);
  const s = decir(d);
  const suma = (k: "mandados" | "entregados" | "respondieron" | "fallidos" | "bajas") => d.numeros.reduce((a, n) => a + n[k], 0);
  const mandados = suma("mandados");
  const total = mandados + d.asignados;
  const { encendido } = d.ajustes;
  const sinMensaje = d.comparacion.van + d.comparacion.faltan;
  const cambiar = (a: "encender" | "pausar") => void hacer(async () => {
    poner(await api(`/envios/${a}`, { metodo: "POST" }));
    toast.success(a === "pausar" ? "Envíos en pausa" : "Envíos encendidos");
  });
  const cifra = (nombre: string, valor: number, detalle?: string) => (
    <div><dt className="text-xs text-muted-foreground">{nombre}</dt><dd className="text-xl font-semibold tabular-nums">{numero(valor)}{detalle && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{detalle}</span>}</dd></div>
  );
  const desde = d.numeros.filter((n) => n.le_tocan > 0).map((n) => n.nombre);
  return (
    <Card>
      <CardHeader>
        <CardDescription>{d.lista ? `Lista del ${diaLargo(d.lista.dia)}` : "Envíos"}</CardDescription>
        <CardTitle><h2 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight"><span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", { bien: "bg-success", ojo: "bg-warning", mal: "bg-destructive", nada: "bg-muted-foreground/50", azul: "bg-primary" }[s.tono])} />{s.titulo}</h2></CardTitle>
        <p className="text-muted-foreground">{s.detalle}</p>
        {!enTelefono && <CardAction>{boton()}</CardAction>}
      </CardHeader>
      <CardContent className="grid gap-4">
        {enTelefono && <div className="grid">{boton()}</div>}
        {total > 0 && (
          <div className="grid gap-1.5">
            <div className="flex flex-wrap justify-between gap-x-3 text-sm tabular-nums"><span>{cuantos(mandados, "mensaje mandado", "mensajes mandados")}</span><span className="text-muted-foreground">{d.clave === "apagado" ? `Saldrían ${numero(d.asignados)}` : `Faltan ${numero(d.asignados)}`}</span></div>
            <Progress value={(mandados / total) * 100} aria-label="Avance de la lista" />
            {sinMensaje > 0 && <p className="text-sm text-muted-foreground tabular-nums">A {cuantos(sinMensaje, "persona más no se le escribe", "personas más no se les escribe")} a propósito, para <Enlace a="/resultados/resumen" className="rounded-sm font-medium text-primary underline-offset-4 hover:underline">medir si escribir sirve</Enlace>.</p>}
          </div>
        )}
        {mandados > 0 && (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {cifra("Entregados", suma("entregados"), porcentaje(suma("entregados"), mandados))}
            {cifra("Respondieron", suma("respondieron"), porcentaje(suma("respondieron"), mandados))}
            {cifra("No se entregaron", suma("fallidos"))}
            {cifra("Pidieron la baja", suma("bajas"))}
          </dl>
        )}
        {d.clave === "apagado" && d.traba && <Aviso tono="ojo" accion={<Enlace a="/descargas" className={buttonVariants({ variant: "outline", size: "sm" })}>Ir a Descargas</Enlace>}>{decir({ ...d, clave: d.traba }).detalle}</Aviso>}
        {error && <Aviso tono="error">{error}</Aviso>}
      </CardContent>
      <Confirmar abierto={preguntando} titulo="¿Encender los envíos?" accion="Encender" alCerrar={() => setPreguntando(false)} alConfirmar={() => cambiar("encender")}>
        <span className="grid gap-3">
          <span>La app empezará a mandar mensajes reales de WhatsApp a clientes. Lo hará sola, todos los días hábiles de {hora(d.ajustes.hora_desde)} a {hora(d.ajustes.hora_hasta)}, hasta que alguien la ponga en pausa. Meta cobra cada mensaje de publicidad.</span>
          {d.lista && <span className="text-foreground">{diaLargo(d.lista.dia)}: {cuantos(d.asignados, "mensaje", "mensajes")}{desde.length > 0 && `, desde ${desde.join(", ")}`}.</span>}
          {d.ajustes.comparacion > 0 && <span>A {d.ajustes.comparacion} de cada 100 personas, elegidas al azar, no se les escribirá en 60 días, para comparar cuántas cotizan y compran sin mensaje.</span>}
          {d.revisados < CASOS && <span className="text-foreground">Todavía no se revisan a mano los {CASOS} casos que pide la metodología: van {d.revisados}.</span>}
        </span>
      </Confirmar>
    </Card>
  );
  function boton() {
    if (encendido) return edita && <Button variant="outline" disabled={ocupado} onClick={() => cambiar("pausar")}><PauseIcon data-icon="inline-start" />Pausar</Button>;
    return admin && <Button disabled={ocupado || !d.elegidos || d.numeros.every((n) => n.impide)} onClick={() => setPreguntando(true)}><PlayIcon data-icon="inline-start" />Encender</Button>;
  }
}

function Antes({ d }: { d: Envios }) {
  const listos = d.numeros.filter((n) => !n.impide).length;
  return (
    <Pasos
      titulo="Antes de encender" listo="Todo listo para encender."
      pasos={[
        { hecho: listos > 0, titulo: "Un número que pueda enviar", detalle: listos ? cuantos(listos, "listo", "listos") : d.numeros.length ? `${d.numeros[0]!.nombre}: ${d.numeros[0]!.impide}` : "Con Meta o con Colibly", a: "/numeros" },
        { hecho: d.elegidos > 0, titulo: "Elegir los mensajes", detalle: d.elegidos ? cuantos(d.elegidos, "elegido", "elegidos") : "De los que Meta ya aprobó", a: "/envios/mensajes" },
        { hecho: d.revisados >= CASOS, titulo: `Revisar ${CASOS} casos a mano`, detalle: d.revisados >= CASOS ? "Muestra completa" : `Van ${d.revisados}`, a: "/seleccion/revision" },
      ]}
    />
  );
}

/** A quién no se le podrá escribir aunque esté en la lista. */
function Faltas({ d }: { d: Envios }) {
  const [todas, setTodas] = useState(false);
  const total = d.faltas.reduce((a, f) => a + f.personas, 0);
  const lista = todas ? d.faltas : d.faltas.slice(0, 5);
  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>A quién no le toca mensaje</h2></CardTitle>
        <CardDescription>{cuantos(total, "persona de la lista", "personas de la lista")}. Nunca se manda un mensaje de otro equipo.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {lista.map((f) => (
            <li key={`${f.falta}${f.segmento}${f.familia}${f.esfera}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="min-w-8 text-right font-medium tabular-nums">{numero(f.personas)}</span>
              <span className="min-w-0 flex-1">{f.falta === "sin_mensaje" ? <>{SEGMENTO[f.segmento]}, {f.familia ?? "sin equipo"}<span className="text-muted-foreground"> · falta un mensaje</span></> : <>{SEGMENTO[f.segmento]}, {titulo(f.esfera)}<span className="text-muted-foreground"> · ningún número le escribe</span></>}</span>
              <Enlace a={f.falta === "sin_mensaje" ? "/copys" : "/numeros"} className="inline-flex items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">{f.falta === "sin_mensaje" ? "Ir a Copys" : "Ir a Números"}<ArrowRightIcon aria-hidden className="size-3.5" /></Enlace>
            </li>
          ))}
        </ul>
        {d.faltas.length > 5 && <Button variant="ghost" size="sm" className="mt-2 -ml-2" onClick={() => setTodas(!todas)}>{todas ? "Ver menos" : `Ver las ${d.faltas.length}`}</Button>}
      </CardContent>
    </Card>
  );
}

function TarjetaNumero({ n, admin, poner }: { n: NumeroQueEnvia; admin: boolean; poner: Poner }) {
  const { ocupado, error, hacer } = useEnvio();
  const espera = n.espera_hasta && Date.parse(n.espera_hasta) > Date.now() ? n.espera_hasta : null;
  const [tono, estado]: [Tono, string] = n.detenido ? ["mal", "Detenido"] : n.impide ? ["ojo", "No puede enviar"] : espera ? ["ojo", `Descansa hasta las ${aQueHora(espera)}`] : ["bien", "Listo"];
  const calidad = CALIDAD[n.calidad ?? ""];
  const mover = (a: "detener" | "reanudar") => void hacer(async () => poner(await api(`/envios/numeros/${n.id}/${a}`, { metodo: "POST" })));
  return (
    <Card>
      <CardHeader>
        <CardTitle><h3>{n.nombre}</h3></CardTitle>
        <CardDescription className="tabular-nums">{conEspacios(n.telefono)}{n.via === "colibly" && " · por Colibly"}</CardDescription>
        {admin && <CardAction>{n.detenido ? <Button size="sm" disabled={ocupado} onClick={() => mover("reanudar")}><PlayIcon data-icon="inline-start" />Reanudar</Button> : <Button variant="ghost" size="sm" className="text-muted-foreground" disabled={ocupado} onClick={() => mover("detener")}><PauseIcon data-icon="inline-start" />Detener</Button>}</CardAction>}
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap gap-1.5"><Estado tono={tono}>{estado}</Estado>{calidad && <Estado tono={calidad[1]}>{calidad[0]}</Estado>}</div>
        {n.impide && <Aviso tono={n.detenido ? "error" : "ojo"} accion={!n.detenido && <Enlace a="/numeros" className={buttonVariants({ variant: "outline", size: "sm" })}>Ir a Números</Enlace>}>{n.impide}</Aviso>}
        <div className="grid gap-1.5">
          <div className="flex justify-between gap-2 text-sm tabular-nums"><span>{numero(n.mandados)} de {numero(n.tope)} al día</span><span className="text-muted-foreground">{n.le_tocan ? `Le tocan ${numero(n.le_tocan)}` : ""}</span></div>
          <Progress value={n.tope ? Math.min(100, (n.mandados / n.tope) * 100) : 0} aria-label={`Mensajes de ${n.nombre}`} />
          {n.calidad === "YELLOW" && <p className="text-xs text-muted-foreground">Con calidad media manda la mitad de los {numero(n.por_dia)} que tiene permitidos.</p>}
        </div>
        {n.mandados > 0 && <p className="text-sm text-muted-foreground tabular-nums">{cuantos(n.entregados, "entregado", "entregados")}, {cuantos(n.respondieron, "respondió", "respondieron")}, {cuantos(n.fallidos, "no se entregó", "no se entregaron")}, {cuantos(n.bajas, "baja", "bajas")}.</p>}
        {error && <Aviso tono="error">{error}</Aviso>}
      </CardContent>
    </Card>
  );
}

function Siguientes({ d, alAbrir }: { d: Envios; alAbrir: (s: Siguiente) => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>{d.clave === "apagado" ? "Los primeros que saldrían" : "Los que siguen"}</h2></CardTitle>
        <CardDescription>Elige a alguien para ver su mensaje tal como le llegaría.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="-mx-2 -mb-2 grid">
          {d.siguientes.map((s) => (
            <li key={s.telefono}>
              <button type="button" onClick={() => alAbrir(s)} className="flex w-full items-center gap-3 rounded-lg px-2 py-(--fila) text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{titulo(s.nombre)}</span><span className="block truncate text-xs text-muted-foreground tabular-nums">{telefono(s.telefono)}<span className="sm:hidden"> · {frase(s.familia)}</span></span></span>
                <span className="w-44 max-sm:hidden"><span className="block truncate">{frase(s.familia)}</span><span className="block truncate text-xs text-muted-foreground">{SEGMENTO[s.segmento]}</span></span>
                <span className="w-44 max-md:hidden"><span className="block truncate">{s.numero}</span><span className="block truncate font-mono text-xs text-muted-foreground">{s.mensaje}</span></span>
                <EyeIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Dias({ d }: { d: Envios }) {
  const celda = "px-1 sm:px-2 py-(--fila) text-right first:pl-0 first:text-left last:pr-0";
  return (
    <Card>
      <CardHeader><CardTitle><h2>Últimos días</h2></CardTitle><CardDescription>Una respuesta cuenta en el día en que salió el mensaje.</CardDescription></CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="text-xs text-muted-foreground"><tr className="border-b">{["Día", "Mandados", "Entregados", "Leídos", "Respondieron", "Bajas", "Fallidos"].map((t, i) => <th key={t} scope="col" className={cn(celda, "font-medium", (i === 3 || i === 6) && "max-sm:hidden")}>{t}</th>)}</tr></thead>
          <tbody className="divide-y">
            {d.dias.map((x) => (
              <tr key={x.dia}>
                <th scope="row" className={cn(celda, "font-normal whitespace-nowrap")}>{diaCalendario(x.dia).slice(0, -5)}</th>
                <td className={celda}>{numero(x.mandados)}</td><td className={celda}>{porcentaje(x.entregados, x.mandados)}</td><td className={cn(celda, "max-sm:hidden")}>{porcentaje(x.leidos, x.mandados)}</td>
                <td className={celda}>{numero(x.respondieron)} <span className="text-muted-foreground">({porcentaje(x.respondieron, x.mandados)})</span></td><td className={celda}>{numero(x.bajas)}</td><td className={cn(celda, "max-sm:hidden")}>{numero(x.fallidos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

const HORAS = (desde: number, hasta: number): [string, string][] => Array.from({ length: hasta - desde + 1 }, (_, i) => [String(desde + i), hora(desde + i)]);

function Ajustes({ abierta, d, poner, alCerrar }: { abierta: boolean; d: Envios; poner: Poner; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const [desde, setDesde] = useState(String(d.ajustes.hora_desde));
  const [hasta, setHasta] = useState(String(d.ajustes.hora_hasta));
  const [comparacion, setComparacion] = useState(String(d.ajustes.comparacion));
  const guardar = async (f: FormData) => {
    const cuerpo = { hora_desde: Number(desde), hora_hasta: Number(hasta), max_fallas: Number(f.get("max_fallas")), sin_nombre: f.get("sin_nombre"), comparacion: Number(comparacion) };
    if (!(await hacer(async () => poner(await api("/envios/ajustes", { metodo: "PUT", cuerpo }))))) return;
    toast.success("Guardado");
    alCerrar();
  };
  return (
    <Ventana abierta={abierta} titulo="Ajustes de los envíos" bajada="Cuántos manda cada número se cambia en Números; el total del día, en Reglas." accion="Guardar" ocupado={ocupado} error={error} alGuardar={(f) => void guardar(f)} alCerrar={alCerrar}>
      <FieldGroup>
        <div className="grid grid-cols-2 gap-4">
          <Field><FieldLabel htmlFor="e-desde">Empieza</FieldLabel><Elegir id="e-desde" valor={desde} valores={HORAS(7, 20)} alCambiar={setDesde} /></Field>
          <Field><FieldLabel htmlFor="e-hasta">Termina</FieldLabel><Elegir id="e-hasta" valor={hasta} valores={HORAS(8, 21)} alCambiar={setHasta} /></Field>
        </div>
        <p className="text-sm text-muted-foreground">Hora del centro de México, de lunes a viernes. Los días festivos de ley no se envía.</p>
        <Field>
          <FieldLabel htmlFor="e-fallas">Detener un número si falla este porcentaje</FieldLabel>
          <Input id="e-fallas" name="max_fallas" type="number" min={5} max={100} required defaultValue={d.ajustes.max_fallas} className="max-w-32 tabular-nums" />
          <FieldDescription>Se mira en sus últimos 50 mensajes, a partir del número 20. También se detiene solo si Meta baja su calidad a roja o lo restringe.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="e-comparacion">A cuántos no escribirles, para comparar</FieldLabel>
          <Elegir id="e-comparacion" valor={comparacion} valores={GRUPO_SIN_MENSAJE(d.ajustes.comparacion)} alCambiar={setComparacion} />
          <FieldDescription>Se eligen al azar y se quedan 60 días sin mensaje. En Resultados se ve cuántos cotizan y compran de cada lado. Si cambias el número, los que ya están en el grupo terminan sus 60 días.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="e-nombre">Cómo saludar a quien no tiene nombre</FieldLabel>
          <Input id="e-nombre" name="sin_nombre" maxLength={30} required defaultValue={d.ajustes.sin_nombre} autoComplete="off" />
          <FieldDescription>Se usa si en Limenka dice algo como «Clínica San José» o solo un teléfono.</FieldDescription>
        </Field>
      </FieldGroup>
    </Ventana>
  );
}
