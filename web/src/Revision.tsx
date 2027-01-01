import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, ClipboardCheckIcon, XIcon } from "lucide-react";
import { cn } from "cn";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api, type Decision } from "./api";
import { mensajeDe, useEstado } from "./estado";
import { Expediente } from "./Expediente";
import { diaCalendario, telefono, titulo } from "./formato";
import { Aviso, Pagina, Vacio } from "./piezas";
import { MOTIVOS } from "./reglas-texto";
import { Enlace, ir } from "./ruta";

type Origen = "lista" | "fila" | "fuera";
interface Resumen { id: number; origen: Origen; dia: string; casos: number; revisados: number; mal: number }
interface Caso { posicion: number; clave: string; nombre: string | null; decision: Decision; veredicto: "bien" | "mal" | null; comentario: string | null }
interface Detalle { id: number; origen: Origen; dia: string; casos: Caso[] }

const ORIGEN: Record<Origen, [nombre: string, para: string]> = {
  lista: ["La lista del día", "Los que recibirían mensaje en la próxima salida"],
  fila: ["Toda la fila", "Cualquiera que pueda recibirlo, en todos los turnos"],
  fuera: ["Los que quedan fuera", "Para ver si se excluye a alguien por error"],
};
const TITULO = "Revisión a mano";

export function Revision({ id }: { id: number | undefined }) {
  return id === undefined ? <Revisiones /> : <Casos key={id} id={id} />;
}

function Revisiones() {
  const hayLista = useEstado().seleccion!.calculo !== null;
  const [todas, setTodas] = useState<Resumen[]>();
  const [origen, setOrigen] = useState<Origen>("lista");
  const [error, setError] = useState("");
  const [creando, setCreando] = useState(false);

  useEffect(() => {
    api<{ revisiones: Resumen[] }>("/seleccion/revisiones").then((r) => setTodas(r.revisiones), (e: unknown) => setError(mensajeDe(e)));
  }, []);

  async function crear() {
    setCreando(true);
    setError("");
    try {
      ir(`/seleccion/revision/${(await api<{ id: number }>("/seleccion/revisiones", { metodo: "POST", cuerpo: { origen } })).id}`);
    } catch (x) {
      setError(mensajeDe(x));
      setCreando(false);
    }
  }

  return (
    <Pagina titulo={TITULO}>
      {error && <Aviso tono="error">{error}</Aviso>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle><h2>Revisar 100 casos al azar</h2></CardTitle>
            <CardDescription>Hay que hacerlo antes de activar los envíos. De cada caso ves la decisión, su motivo y todo lo que Limenka sabe de ese teléfono.</CardDescription>
          </CardHeader>
          <CardContent>
            <RadioGroup value={origen} onValueChange={(v) => setOrigen(v as Origen)} aria-label="De dónde salen los casos">
              {(Object.entries(ORIGEN) as [Origen, [string, string]][]).map(([k, [nombre, para]]) => (
                <FieldLabel key={k} htmlFor={`origen-${k}`}>
                  <Field orientation="horizontal">
                    <div className="grid flex-1 gap-0.5"><span>{nombre}</span><span className="font-normal text-muted-foreground">{para}</span></div>
                    <RadioGroupItem id={`origen-${k}`} value={k} />
                  </Field>
                </FieldLabel>
              ))}
            </RadioGroup>
          </CardContent>
          <CardFooter className="gap-3">
            <Button disabled={!hayLista || creando} onClick={() => void crear()}>{creando && <Spinner data-icon="inline-start" />}{creando ? "Sacando casos…" : "Sacar 100 casos"}</Button>
            {!hayLista && <span className="text-muted-foreground">Primero tiene que haber una lista calculada.</span>}
          </CardFooter>
        </Card>
        <Card>
          <CardHeader><CardTitle><h2>Revisiones</h2></CardTitle></CardHeader>
          <CardContent>
            {!todas ? !error && <Skeleton className="h-24" /> : todas.length === 0 ? (
              <Vacio className="p-4" icono={<ClipboardCheckIcon />} titulo="Ninguna todavía">Aquí queda cada revisión para continuarla o volver a ver su resultado.</Vacio>
            ) : (
              <ul className="-my-3 divide-y">
                {todas.map((r) => (
                  <li key={r.id} className="grid gap-2 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{ORIGEN[r.origen][0]}</p>
                        <p className="text-muted-foreground tabular-nums">{diaCalendario(r.dia)} · {r.revisados} de {r.casos} revisados · {r.mal} mal</p>
                      </div>
                      <Enlace a={`/seleccion/revision/${r.id}`} className={buttonVariants({ variant: r.revisados < r.casos ? "default" : "outline", size: "sm" })}>{r.revisados < r.casos ? "Continuar" : "Ver resultado"}</Enlace>
                    </div>
                    <Progress value={(r.revisados / r.casos) * 100} aria-label={`Avance de la revisión del ${diaCalendario(r.dia)}`} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </Pagina>
  );
}

const Tecla = ({ children }: { children: ReactNode }) => (
  <kbd aria-hidden className="pointer-events-none ml-1 hidden size-4.5 items-center justify-center rounded border border-current/25 font-sans text-[0.65rem] opacity-70 lg:inline-flex">{children}</kbd>
);

function Casos({ id }: { id: number }) {
  const [d, setD] = useState<Detalle>();
  const [n, setN] = useState(0);
  const [resultado, setResultado] = useState(false);
  const [error, setError] = useState("");
  const [comentario, setComentario] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api<Detalle>(`/seleccion/revisiones/${id}`).then((r) => {
      setD(r);
      const falta = r.casos.findIndex((c) => !c.veredicto);
      setN(falta < 0 ? 0 : falta);
      setResultado(falta < 0);
    }, (e: unknown) => setError(mensajeDe(e)));
  }, [id]);
  const caso = d?.casos[n];
  useEffect(() => setComentario(caso?.comentario ?? ""), [caso?.posicion, caso?.comentario]);

  const irA = (lugar: number) => {
    setN(lugar);
    setResultado(false);
    scrollTo({ top: 0 });
  };

  async function calificar(veredicto: "bien" | "mal") {
    if (!d || !caso || guardando) return;
    setGuardando(true);
    setError("");
    try {
      await api(`/seleccion/revisiones/${id}/casos/${caso.posicion}`, { metodo: "PUT", cuerpo: { veredicto, comentario: comentario || null } });
      const casos = d.casos.map((c) => (c.posicion === caso.posicion ? { ...c, veredicto, comentario: comentario.trim() || null } : c));
      setD({ ...d, casos });
      const siguiente = [...casos.slice(n + 1), ...casos.slice(0, n)].find((c) => !c.veredicto);
      if (siguiente) irA(casos.indexOf(siguiente));
      else setResultado(true);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setGuardando(false);
    }
  }

  // Atajos de teclado: B está bien, M está mal, flechas para moverse.
  const tecla = useRef<(e: KeyboardEvent) => void>(() => {});
  tecla.current = (e) => {
    if (!d || resultado || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.target instanceof Element && e.target.closest("input, textarea, [role=dialog], [role=alertdialog], [role=menu]")) return;
    const k = e.key.toLowerCase();
    if (k === "b") void calificar("bien");
    else if (k === "m") void calificar("mal");
    else if (k === "arrowleft" && n > 0) irA(n - 1);
    else if (k === "arrowright" && n < d.casos.length - 1) irA(n + 1);
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => tecla.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  const volver = <Enlace a="/seleccion/revision" className={buttonVariants({ variant: "ghost" })}>Todas las revisiones</Enlace>;
  if (!d || !caso) return <Pagina titulo={TITULO} acciones={volver}>{error ? <Aviso tono="error">{error}</Aviso> : <Skeleton className="h-64 rounded-xl" />}</Pagina>;
  const revisados = d.casos.filter((c) => c.veredicto).length;
  const malos = d.casos.filter((c) => c.veredicto === "mal");

  return (
    <Pagina titulo={TITULO} acciones={volver}>
      <div className="grid gap-2 text-sm">
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5"><span className="font-medium">{ORIGEN[d.origen][0]} · {diaCalendario(d.dia)}</span><span className="text-muted-foreground tabular-nums">{revisados} de {d.casos.length} revisados · {malos.length} mal</span></div>
        <Progress value={(revisados / d.casos.length) * 100} aria-label="Casos revisados" />
      </div>
      {error && <Aviso tono="error">{error}</Aviso>}
      {resultado ? (
        <Card>
          <CardHeader>
            <CardTitle><h2>{malos.length === 0 ? `Los ${revisados} casos revisados están bien` : `${malos.length} de ${revisados} casos están mal`}</h2></CardTitle>
            {malos.length > 0 && <CardDescription>Con estos comentarios se corrigen las reglas.</CardDescription>}
          </CardHeader>
          {malos.length > 0 && (
            <CardContent>
              <ul className="-my-3 divide-y">
                {malos.map((c) => (
                  <li key={c.posicion} className="grid gap-0.5 py-3">
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <button className="rounded-sm font-medium underline-offset-4 hover:underline" onClick={() => irA(d.casos.indexOf(c))}>{titulo(c.nombre)}</button>
                      <span className="text-muted-foreground tabular-nums">{telefono(c.clave.startsWith("c:") ? null : c.clave)} · {c.decision.turno ? "Entraba a la fila" : MOTIVOS[c.decision.razones[0]!.motivo]}</span>
                    </p>
                    <p className={cn(!c.comentario && "text-muted-foreground")}>{c.comentario ?? "Sin comentario"}</p>
                  </li>
                ))}
              </ul>
            </CardContent>
          )}
          <CardFooter><Button variant="outline" onClick={() => irA(Math.max(0, d.casos.findIndex((c) => !c.veredicto)))}>{revisados < d.casos.length ? "Seguir revisando" : "Ver los casos"}</Button></CardFooter>
        </Card>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="grid grid-cols-1 gap-4">
            <div>
              <h2 className="text-lg font-medium">{titulo(caso.nombre)}</h2>
              <p className="text-sm text-muted-foreground tabular-nums">{telefono(caso.clave.startsWith("c:") ? null : caso.clave)}</p>
            </div>
            <Expediente clave={caso.clave} />
          </div>
          <Card className="sticky bottom-4 z-10 max-lg:shadow-lg lg:top-20 lg:bottom-auto" size="sm">
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-2">
                <h2>¿La decisión es correcta?</h2>
                {caso.veredicto && <Badge variant={caso.veredicto === "bien" ? "secondary" : "destructive"}>{caso.veredicto === "bien" ? "Estaba bien" : "Estaba mal"}</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <Field>
                <FieldLabel htmlFor="comentario" className="max-lg:sr-only">Comentario (opcional)</FieldLabel>
                <Textarea id="comentario" className="min-h-9 lg:min-h-20" placeholder="Qué está mal o por qué" maxLength={1000} value={comentario} onChange={(e) => setComentario(e.target.value)} />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Button size="lg" disabled={guardando} onClick={() => void calificar("bien")}><CheckIcon data-icon="inline-start" />Está bien<Tecla>B</Tecla></Button>
                <Button size="lg" variant="destructive" disabled={guardando} onClick={() => void calificar("mal")}><XIcon data-icon="inline-start" />Está mal<Tecla>M</Tecla></Button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <Button variant="ghost" size="icon-sm" aria-label="Caso anterior" disabled={n === 0} onClick={() => irA(n - 1)}><ChevronLeftIcon /></Button>
                <span className="text-muted-foreground tabular-nums">Caso {n + 1} de {d.casos.length}</span>
                <Button variant="ghost" size="icon-sm" aria-label="Caso siguiente" disabled={n === d.casos.length - 1} onClick={() => irA(n + 1)}><ChevronRightIcon /></Button>
              </div>
              {revisados > 0 && <Button variant="link" size="sm" className="h-auto" onClick={() => { setResultado(true); scrollTo({ top: 0 }); }}>Ver el resultado hasta ahora</Button>}
            </CardContent>
          </Card>
        </div>
      )}
    </Pagina>
  );
}
