import { CloudDownloadIcon, KeyRoundIcon } from "lucide-react";
import { cn } from "cn";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, type Cobertura, type Conexion, type Descarga, type EstadoDescarga, viva } from "./api";
import { mensajeDe, useEstado, usePermiso } from "./estado";
import { CampoFecha } from "./fechas";
import { diaCalendario, duracion, fecha, fechaHora, numero, periodo, sumarDias, titulo } from "./formato";
import { Mapa } from "./Mapa";
import { Aviso, Confirmar, Elegir, Pagina, Vacio } from "./piezas";
import { Enlace } from "./ruta";

const PRIMER_DIA = "2019-01-01";
// Antes de esta fecha Limenka no tiene seguimientos registrados.
const PRIMER_SEGUIMIENTO = "2022-10-01";

const ESTADO: Record<EstadoDescarga, [texto: string, punto: string]> = {
  pendiente: ["En espera", "bg-primary"], en_curso: ["Descargando", "bg-primary"], terminada: ["Completa", "bg-success"],
  con_fallas: ["Incompleta", "bg-warning"], fallida: ["Se detuvo", "bg-destructive"], cancelada: ["Cancelada", "bg-muted-foreground"],
};

const Estado = ({ e }: { e: EstadoDescarga }) => <Badge variant="outline"><span aria-hidden className={cn("size-1.5 rounded-full", ESTADO[e][1])} />{ESTADO[e][0]}</Badge>;

export function Descargas() {
  const { descargas: lista, errorDescargas, enCurso } = useEstado();
  const [conexion, setConexion] = useState<Conexion>();
  const [cobertura, setCobertura] = useState<Cobertura>();
  const [error, setError] = useState("");
  const actual = lista?.descargas[0];
  const { admin } = usePermiso();

  useEffect(() => {
    api<Conexion>("/conexion").then(setConexion, (e) => setError(mensajeDe(e)));
  }, [actual?.id, actual?.estado]);

  useEffect(() => {
    let vigente = true;
    const leer = () => {
      if (!document.hidden) api<Cobertura>("/descargas/cobertura").then((c) => vigente && setCobertura(c), () => {});
    };
    leer();
    // Al terminar, el servidor aún puede tener la cuenta de hace unos segundos.
    const reloj = enCurso ? setInterval(leer, 9000) : setTimeout(leer, 9000);
    return () => {
      vigente = false;
      clearInterval(reloj);
    };
  }, [enCurso, actual?.id]);

  const falla = error || errorDescargas;
  if (!conexion || !lista) {
    return <Pagina titulo="Descargas">{falla ? <Aviso tono="error">{falla}</Aviso> : <div className="grid gap-4" role="status" aria-label="Cargando"><Skeleton className="h-24 rounded-xl" /><Skeleton className="h-80 rounded-xl" /></div>}</Pagina>;
  }
  if (!conexion.conectada) return <Pagina titulo="Descargas">{admin ? <Conectar alGuardar={setConexion} /> : <Vacio icono={<CloudDownloadIcon />} titulo="Limenka no está conectado">Un administrador tiene que poner el token.</Vacio>}</Pagina>;

  const ultimaBuena = lista.descargas.find((d) => d.estado === "terminada");
  const vacio = cobertura !== undefined && cobertura.totales.contactos === 0;

  return (
    <Pagina titulo="Descargas">
      {falla && <Aviso tono="error">{falla}</Aviso>}
      {conexion.problema && <Aviso tono="error">{conexion.problema}</Aviso>}
      {actual && (enCurso || ["con_fallas", "fallida", "cancelada"].includes(actual.estado)) && <Avance d={actual} />}
      <div className={cn("grid items-start gap-4", admin && "lg:grid-cols-[minmax(0,1fr)_20rem]")}>
        <div className="grid min-w-0 gap-4">
          <Card>
            <CardHeader>
              <CardTitle><h2>Lo que hay descargado</h2></CardTitle>
              <CardDescription>{ultimaBuena ? `Última descarga completa: ${fechaHora(ultimaBuena.terminado_en)}` : "Todavía no hay una descarga completa"}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6">
              {vacio && !enCurso ? <Vacio icono={<CloudDownloadIcon />} titulo="Aún no hay datos">Elige el periodo en Nueva descarga.</Vacio> : (
                <>
                  <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    {(["contactos", "cotizaciones", "seguimientos", "pedidos"] as const).map((k) => (
                      <div key={k}>
                        <dt className="text-muted-foreground">{titulo(k)}</dt>
                        <dd className="text-2xl font-semibold tracking-tight">
                          {cobertura ? <Enlace a={`/datos/${k}`} className="rounded-sm underline-offset-4 hover:underline">{numero(cobertura.totales[k])}</Enlace> : <Skeleton className="mt-1 h-7 w-24" />}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {cobertura ? <Mapa cobertura={cobertura} hoy={lista.hoy} enCurso={enCurso} /> : <Skeleton className="h-64" />}
                </>
              )}
            </CardContent>
          </Card>
          {lista.descargas.length > 0 && <Historial descargas={lista.descargas} />}
        </div>
        {admin && <div className="grid gap-4">
          <Nueva hoy={lista.hoy} primera={!ultimaBuena} />
          <Automatica conexion={conexion} hoy={lista.hoy} alGuardar={setConexion} />
          <Acceso conexion={conexion} alGuardar={setConexion} />
        </div>}
      </div>
    </Pagina>
  );
}

function Avance({ d }: { d: Descarga }) {
  const { refrescarDescargas } = useEstado();
  const { admin } = usePermiso();
  const [enviando, setEnviando] = useState(false);
  const [preguntando, setPreguntando] = useState(false);
  const inicio = useRef<{ id: number; t: number; hechos: number }>(undefined);
  const activa = viva(d);
  const hechos = d.listos + d.fallidos;

  // El tiempo restante se calcula con el ritmo visto desde que se abrió la
  // pantalla, porque una descarga reanudada no avanzó de corrido.
  if (inicio.current?.id !== d.id) inicio.current = { id: d.id, t: Date.now(), hechos };
  const vistos = hechos - inicio.current.hechos;
  const restante = activa && vistos >= 4 ? ((Date.now() - inicio.current.t) / vistos) * (d.tramos - hechos) : null;

  async function mandar(accion: "cancelar" | "reintentar") {
    setEnviando(true);
    try {
      await api(`/descargas/${d.id}/${accion}`, { metodo: "POST" });
      await refrescarDescargas();
    } catch (e) {
      toast.error(mensajeDe(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">{activa && <Spinner />}<h2>{d.cancelar && activa ? "Cancelando la descarga" : activa ? "Descargando de Limenka" : "La última descarga no se completó"}</h2></CardTitle>
        <CardDescription className="tabular-nums">{hechos} de {d.tramos} periodos{restante !== null && !d.cancelar && `, faltan ${duracion(restante)}`}</CardDescription>
        <CardAction className={cn(!admin && "hidden")}>
          {activa
            ? <Button variant="outline" disabled={enviando || d.cancelar} onClick={() => setPreguntando(true)}>Cancelar</Button>
            : <Button disabled={enviando} onClick={() => void mandar("reintentar")}>Reanudar lo que falta</Button>}
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Progress value={(hechos / (d.tramos || 1)) * 100} aria-label="Avance de la descarga" />
        <p className="text-muted-foreground tabular-nums">{numero(d.contactos)} contactos, {numero(d.cotizaciones)} cotizaciones, {numero(d.seguimientos)} seguimientos y {numero(d.pedidos)} pedidos leídos</p>
        {d.error && <Aviso tono="error">{d.error}</Aviso>}
      </CardContent>
      <Confirmar abierto={preguntando} titulo="¿Cancelar la descarga?" accion="Cancelar la descarga" peligro alConfirmar={() => void mandar("cancelar")} alCerrar={() => setPreguntando(false)}>
        Lo que ya se descargó se conserva. Después puedes reanudar lo que falte.
      </Confirmar>
    </Card>
  );
}

function FormaToken({ alGuardar }: { alGuardar: (c: Conexion) => void }) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const token = new FormData(e.currentTarget).get("token");
    setEnviando(true);
    setError("");
    try {
      const c = await api<Conexion>("/conexion/token", { metodo: "PUT", cuerpo: { token } });
      toast.success("Token guardado");
      alGuardar(c);
    } catch (err) {
      setError(mensajeDe(err));
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={(e) => void guardar(e)}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="token">Token de Limenka</FieldLabel>
          <Input id="token" name="token" type="password" autoComplete="off" spellCheck={false} required aria-describedby="ayuda-token" />
          <FieldDescription id="ayuda-token">Se prueba con Limenka y se guarda cifrado. No se vuelve a mostrar.</FieldDescription>
        </Field>
        {error && <Aviso tono="error">{error}</Aviso>}
        <Button type="submit" disabled={enviando}>{enviando && <Spinner data-icon="inline-start" />}{enviando ? "Probando…" : "Guardar token"}</Button>
      </FieldGroup>
    </form>
  );
}

const Conectar = ({ alGuardar }: { alGuardar: (c: Conexion) => void }) => (
  <Card className="mx-auto w-full max-w-md">
    <CardHeader>
      <CardTitle><h2>Conecta Limenka</h2></CardTitle>
      <CardDescription>Con el token la app puede leer contactos, cotizaciones, seguimientos y pedidos. No cambia nada en Limenka.</CardDescription>
    </CardHeader>
    <CardContent><FormaToken alGuardar={alGuardar} /></CardContent>
  </Card>
);

function Acceso({ conexion, alGuardar }: { conexion: Conexion; alGuardar: (c: Conexion) => void }) {
  const [abierto, setAbierto] = useState(false);
  const dias = conexion.vence_en ? Math.floor((Date.parse(conexion.vence_en) - Date.now()) / 86_400_000) : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>Acceso a Limenka</h2></CardTitle>
        <CardDescription>{titulo(conexion.usuario)}</CardDescription>
        <CardAction><Button variant="outline" size="sm" onClick={() => setAbierto(true)}><KeyRoundIcon data-icon="inline-start" />Cambiar token</Button></CardAction>
      </CardHeader>
      <CardContent className="grid gap-2">
        {dias !== null && <p className={cn(dias < 30 && "font-medium text-warning")}>{dias < 0 ? "El token venció el " : "El token vence el "}{fecha(conexion.vence_en)}.</p>}
        <details className="text-muted-foreground">
          <summary className="cursor-pointer rounded-sm hover:text-foreground">{conexion.esferas.length === 1 ? "Ve 1 esfera" : `Ve ${conexion.esferas.length} esferas`}</summary>
          <p className="mt-1">{conexion.esferas.map(titulo).join(", ")}</p>
        </details>
      </CardContent>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cambiar el token</DialogTitle>
            <DialogDescription>El nuevo reemplaza al de {titulo(conexion.usuario)} en todas las descargas, también en la diaria.</DialogDescription>
          </DialogHeader>
          <FormaToken alGuardar={(c) => { alGuardar(c); setAbierto(false); }} />
        </DialogContent>
      </Dialog>
    </Card>
  );
}

type Plan = "reciente" | "primera" | "historial" | "otro";

function Nueva({ hoy, primera }: { hoy: string; primera: boolean }) {
  const { enCurso, refrescarDescargas } = useEstado();
  const planes: [Plan, string, string][] = [
    ["reciente", "Últimos 30 días", "Lo más rápido"],
    ["primera", "Todo, con 90 días de seguimientos", "Lo que hace la descarga diaria"],
    ["historial", "Todo, con seguimientos desde 2022", "Lo más pesado para Limenka"],
    ["otro", "Elegir fechas", "Un periodo a la medida"],
  ];
  const [plan, setPlan] = useState<Plan>(primera ? "primera" : "reciente");
  const [otro, setOtro] = useState({ desde: sumarDias(hoy, -30), hasta: hoy, notas: sumarDias(hoy, -30), conNotas: true });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  async function descargar(e: FormEvent) {
    e.preventDefault();
    const cuerpo = {
      reciente: { desde: sumarDias(hoy, -30), hasta: hoy, notasDesde: sumarDias(hoy, -30) },
      primera: { desde: PRIMER_DIA, hasta: hoy, notasDesde: sumarDias(hoy, -90) },
      historial: { desde: PRIMER_DIA, hasta: hoy, notasDesde: PRIMER_SEGUIMIENTO },
      otro: { desde: otro.desde, hasta: otro.hasta, notasDesde: otro.conNotas ? otro.notas : null },
    }[plan];
    setEnviando(true);
    setError("");
    try {
      await api("/descargas", { metodo: "POST", cuerpo });
      await refrescarDescargas();
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Card>
      <form className="contents" onSubmit={(e) => void descargar(e)}>
        <CardHeader><CardTitle><h2>Nueva descarga</h2></CardTitle></CardHeader>
        <CardContent>
          <FieldGroup className="gap-4">
            <RadioGroup value={plan} onValueChange={(v) => setPlan(v as Plan)} aria-label="Qué descargar">
              {planes.map(([k, nombre, detalle]) => (
                <FieldLabel key={k} htmlFor={`plan-${k}`}>
                  <Field orientation="horizontal">
                    <div className="grid flex-1 gap-0.5"><span>{nombre}</span><span className="font-normal text-muted-foreground">{detalle}</span></div>
                    <RadioGroupItem id={`plan-${k}`} value={k} />
                  </Field>
                </FieldLabel>
              ))}
            </RadioGroup>
            {plan === "otro" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field><FieldLabel htmlFor="desde">Desde</FieldLabel><CampoFecha id="desde" valor={otro.desde} max={otro.hasta} alCambiar={(desde) => setOtro({ ...otro, desde })} /></Field>
                  <Field><FieldLabel htmlFor="hasta">Hasta</FieldLabel><CampoFecha id="hasta" valor={otro.hasta} max={hoy} alCambiar={(hasta) => setOtro({ ...otro, hasta })} /></Field>
                </div>
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="con-notas">Incluir seguimientos</FieldLabel>
                  <Switch id="con-notas" checked={otro.conNotas} onCheckedChange={(conNotas) => setOtro({ ...otro, conNotas })} />
                </Field>
                {otro.conNotas && (
                  <Field>
                    <FieldLabel htmlFor="notas">Seguimientos desde</FieldLabel>
                    <CampoFecha id="notas" valor={otro.notas} max={otro.hasta} alCambiar={(notas) => setOtro({ ...otro, notas })} />
                    <FieldDescription>Son unas 60 consultas a Limenka por cada mes reciente.</FieldDescription>
                  </Field>
                )}
              </>
            )}
            {error && <Aviso tono="error">{error}</Aviso>}
          </FieldGroup>
        </CardContent>
        <CardFooter><Button type="submit" className="w-full" disabled={enCurso || enviando}>{enviando && <Spinner data-icon="inline-start" />}{enCurso ? "Hay una descarga en curso" : enviando ? "Iniciando…" : "Descargar"}</Button></CardFooter>
      </form>
    </Card>
  );
}

function Automatica({ conexion, hoy, alGuardar }: { conexion: Conexion; hoy: string; alGuardar: (c: Conexion) => void }) {
  const guardada = { activa: conexion.auto_activa, hora: conexion.auto_hora, desde: conexion.auto_desde, diasNotas: conexion.auto_dias_notas };
  const [v, setV] = useState(guardada);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const cambiar = (c: Partial<typeof v>) => setV({ ...v, ...c });
  const igual = v.activa === guardada.activa && v.hora === guardada.hora && v.desde === guardada.desde && v.diasNotas === guardada.diasNotas;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      alGuardar(await api<Conexion>("/conexion/automatica", { metodo: "PUT", cuerpo: v }));
      toast.success(v.activa ? "Descarga diaria guardada" : "Descarga diaria apagada");
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Card>
      <form className="contents" onSubmit={(e) => void guardar(e)}>
        <CardHeader>
          <CardTitle><h2><label htmlFor="auto">Descarga diaria</label></h2></CardTitle>
          <CardDescription>{guardada.activa ? `Todos los días a las ${String(guardada.hora).padStart(2, "0")}:00` : "Apagada"}</CardDescription>
          <CardAction><Switch id="auto" checked={v.activa} onCheckedChange={(activa) => cambiar({ activa })} /></CardAction>
        </CardHeader>
        {(v.activa || error) && (
          <CardContent>
            <FieldGroup className="gap-4">
              {v.activa && (
                <>
                  <div className="grid grid-cols-2 items-end gap-2">
                    <Field><FieldLabel htmlFor="hora">Hora (CDMX)</FieldLabel>
                      <Elegir id="hora" valor={String(v.hora)} valores={Array.from({ length: 24 }, (_, h) => [String(h), `${String(h).padStart(2, "0")}:00`])} alCambiar={(h) => cambiar({ hora: Number(h) })} />
                    </Field>
                    <Field><FieldLabel htmlFor="dias-notas">Seguimientos</FieldLabel>
                      <InputGroup>
                        <InputGroupInput id="dias-notas" type="number" min={1} max={730} required aria-describedby="dias-notas-unidad" value={v.diasNotas || ""} onChange={(e) => cambiar({ diasNotas: Number(e.target.value) })} />
                        <InputGroupAddon align="inline-end" id="dias-notas-unidad">días</InputGroupAddon>
                      </InputGroup>
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel htmlFor="auto-desde">Lo demás, desde</FieldLabel>
                    <CampoFecha id="auto-desde" valor={v.desde} max={hoy} alCambiar={(desde) => cambiar({ desde })} />
                    <FieldDescription>Contactos, cotizaciones y pedidos se leen completos cada vez, porque Limenka no avisa qué registros viejos cambiaron.</FieldDescription>
                  </Field>
                </>
              )}
              {error && <Aviso tono="error">{error}</Aviso>}
            </FieldGroup>
          </CardContent>
        )}
        {!igual && (
          <CardFooter className="gap-2">
            <Button type="submit" disabled={guardando}>{guardando && <Spinner data-icon="inline-start" />}{guardando ? "Guardando…" : "Guardar"}</Button>
            <Button type="button" variant="ghost" disabled={guardando} onClick={() => setV(guardada)}>Descartar</Button>
          </CardFooter>
        )}
      </form>
    </Card>
  );
}

const registros = (d: Descarga) => d.contactos + d.cotizaciones + d.seguimientos + d.pedidos;

function Historial({ descargas }: { descargas: Descarga[] }) {
  return (
    <Card>
      <CardHeader><CardTitle><h2>Descargas anteriores</h2></CardTitle></CardHeader>
      <CardContent className="@container/historial">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent [&>th]:text-xs [&>th]:text-muted-foreground">
              <TableHead className="pl-0">Inicio</TableHead><TableHead>Resultado</TableHead>
              <TableHead className="hidden @2xl/historial:table-cell">Periodo</TableHead><TableHead className="hidden @3xl/historial:table-cell">Seguimientos desde</TableHead>
              <TableHead className="text-right">Registros</TableHead>
              <TableHead className="hidden text-right @md/historial:table-cell" title="Registros que estaban en Limenka y esta descarga ya no trajo">Ya no vienen</TableHead>
              <TableHead className="hidden pr-0 text-right @md/historial:table-cell">Duración</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {descargas.map((d) => (
              <TableRow key={d.id}>
                <TableCell className="pl-0">{fechaHora(d.iniciado_en ?? d.creado_en)}{d.origen === "automatica" && <span className="text-muted-foreground"> · diaria</span>}</TableCell>
                <TableCell><Estado e={d.estado} /></TableCell>
                <TableCell className="hidden @2xl/historial:table-cell">{periodo(d.desde, d.hasta)}</TableCell>
                <TableCell className="hidden @3xl/historial:table-cell">{d.notas_desde ? diaCalendario(d.notas_desde) : "Sin seguimientos"}</TableCell>
                <TableCell className="text-right">{numero(registros(d))}</TableCell>
                <TableCell className="hidden text-right @md/historial:table-cell">{d.ausentes === null ? "—" : numero(d.ausentes)}</TableCell>
                <TableCell className="hidden pr-0 text-right @md/historial:table-cell">{d.iniciado_en && d.terminado_en ? duracion(Date.parse(d.terminado_en) - Date.parse(d.iniciado_en)) : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
