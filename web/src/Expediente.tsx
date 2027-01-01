import { BanIcon, CircleCheckIcon, CircleSlashIcon, RotateCcwIcon } from "lucide-react";
import { cn } from "cn";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type Decision, type Motivo } from "./api";
import { mensajeDe, usePermiso } from "./estado";
import { diaCalendario, frase, numero, telefono, titulo } from "./formato";
import { Renglon, Seccion } from "./historial";
import { Aviso, Confirmar, EtiquetaTipo } from "./piezas";
import { MOTIVOS, TURNOS } from "./reglas-texto";

interface Detalle {
  clave: string;
  telefono: string | null;
  bloqueo: { activo: boolean; detalle: string } | null;
  decision: Decision;
  contactos: {
    id: string; nombre: string | null; telefono: string | null; telefono_alterno: string | null; es_cliente: boolean; fase: string | null; categoria: string | null;
    perfil: string | null; dia: string | null; esfera: string | null; ejecutivo: string | null;
  }[];
  cotizaciones: { id: string; folio: string | null; fase: string | null; categorias: string[]; cerrada: boolean; descartada: boolean; dia: string | null; esfera: string | null }[];
  pedidos: { id: string; folio: string | null; estatus: string | null; estatus_salida: string | null; es_demo: boolean; categorias: string[]; dia: string | null }[];
  seguimientos: { dia: string | null; canal: string | null; motivo: string | null; observaciones: string | null; clase: "sistema" | "plantilla" | "persona"; senal: Motivo | null }[];
  totalSeguimientos: number;
}

const CLASE = { sistema: "Automático", plantilla: "Plantilla", persona: "Persona" };
const dia = (d: string | null) => (d ? diaCalendario(d) : "sin fecha");
const unir = (...t: (string | null | undefined)[]) => t.filter((x) => x && x !== "—").join(" · ");

/** Todo lo que se sabe de un teléfono y por qué entra o queda fuera. */
export function Expediente({ clave, alCambiar }: { clave: string; alCambiar?: () => void }) {
  const { edita } = usePermiso();
  const [d, setD] = useState<Detalle>();
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [preguntando, setPreguntando] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const corte = new AbortController();
    setError("");
    api<Detalle>(`/seleccion/expediente/${encodeURIComponent(clave)}`, { senal: corte.signal }).then(setD, (x: unknown) => {
      if (!corte.signal.aborted) setError(mensajeDe(x, "No se pudo abrir el teléfono."));
    });
    return () => corte.abort();
  }, [clave, version]);

  async function bloquear(activo: boolean) {
    setGuardando(true);
    try {
      await api(`/seleccion/bloqueo/${encodeURIComponent(clave)}`, { metodo: "PUT", cuerpo: { activo } });
      toast.success(activo ? "Marcado como No contactar" : "Se quitó No contactar");
      setVersion((v) => v + 1);
      alCambiar?.();
    } catch (x) {
      toast.error(mensajeDe(x, "No se pudo guardar."));
    } finally {
      setGuardando(false);
    }
  }

  if (!d || d.clave !== clave) {
    if (error) return <Aviso tono="error">{error}</Aviso>;
    return <div className="grid gap-4" role="status" aria-label="Cargando"><Skeleton className="h-36 rounded-xl" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>;
  }
  const { decision: x } = d;
  const r = x.registro;
  const bloqueado = x.razones.some((z) => z.motivo === "no_contactar");
  const entra = x.turno !== null;
  return (
    <div className="grid grid-cols-1 gap-6">
      {error && <Aviso tono="error">{error}</Aviso>}
      <section aria-label="Decisión" className={cn("grid grid-cols-1 gap-3 rounded-xl border p-4 text-sm", entra ? "border-primary/30 bg-primary/5" : "bg-muted/50")}>
        <h3 className="flex items-center gap-2 text-base font-medium">
          {entra ? <CircleCheckIcon className="size-5 text-primary" /> : <CircleSlashIcon className="size-5 text-muted-foreground" />}
          {entra ? "Puede recibir el mensaje" : "Queda fuera"}
        </h3>
        {entra ? <p>Turno {x.turno}: {TURNOS[x.turno!]!.toLowerCase()}.</p> : (
          <ul className="grid gap-3">
            {x.razones.map((z) => (
              <li key={z.motivo} className="grid gap-1">
                <p><span className="font-medium">{MOTIVOS[z.motivo]}.</span> {z.detalle}.</p>
                {z.nota && <blockquote className="border-l-2 pl-3 text-muted-foreground">{z.nota}</blockquote>}
              </li>
            ))}
          </ul>
        )}
        {!entra && x.libre && <p>Puede entrar desde el {diaCalendario(x.libre)}.</p>}
        <p className="text-muted-foreground">
          Lo representa su {r.tipo === "lead" ? "registro" : r.tipo === "oportunidad" ? "cotización" : "registro de cliente"} del {dia(r.dia)}: {frase(r.categoria)}, {titulo(r.esfera)}, {titulo(r.ejecutivo)}.
        </p>
        {edita && d.telefono && (
          <div>
            <Button variant="outline" size="sm" disabled={guardando} onClick={() => setPreguntando(true)}>
              {bloqueado ? <RotateCcwIcon data-icon="inline-start" /> : <BanIcon data-icon="inline-start" />}{bloqueado ? "Quitar No contactar" : "Marcar No contactar"}
            </Button>
          </div>
        )}
      </section>

      <Seccion titulo={d.contactos.length > 1 ? "Contactos con este teléfono" : "Contacto"} cuenta={d.contactos.length > 1 ? d.contactos.length : undefined}>
        {d.contactos.map((c) => (
          <Renglon key={c.id} titulo={titulo(c.nombre)} lado={`alta ${dia(c.dia)}`}>
            <p>{unir(frase(c.fase), frase(c.categoria), frase(c.perfil))}</p>
            <p className="flex items-center justify-between gap-2 text-muted-foreground"><span className="truncate">{unir(titulo(c.ejecutivo), titulo(c.esfera))}</span><EtiquetaTipo tipo={c.es_cliente ? "cliente" : "lead"} /></p>
          </Renglon>
        ))}
      </Seccion>

      <Seccion titulo="Cotizaciones" cuenta={d.cotizaciones.length} vacio="Ninguna.">
        {d.cotizaciones.map((q) => (
          <Renglon key={q.id} titulo={q.folio ?? "Sin folio"} lado={dia(q.dia)}>
            <p>{q.categorias.map(frase).join(", ") || "Sin categoría"}</p>
            <p className="text-muted-foreground">{unir(q.descartada ? "Descartada" : q.cerrada ? "Cerrada" : frase(q.fase), titulo(q.esfera))}</p>
          </Renglon>
        ))}
      </Seccion>

      <Seccion titulo="Pedidos" cuenta={d.pedidos.length} vacio="Ninguno.">
        {d.pedidos.map((p) => (
          <Renglon key={p.id} titulo={<>{p.folio ?? "Sin folio"}{p.es_demo && <Badge variant="secondary" className="ml-2">Demo</Badge>}</>} lado={dia(p.dia)}>
            <p>{p.categorias.map(frase).join(", ") || "Sin categoría"}</p>
            <p className="text-muted-foreground">{unir(frase(p.estatus), frase(p.estatus_salida))}</p>
          </Renglon>
        ))}
      </Seccion>

      <div className="grid grid-cols-1 gap-2">
        <Seccion titulo="Seguimientos" cuenta={d.totalSeguimientos} vacio="Ninguno en los periodos descargados.">
          {d.seguimientos.map((s, i) => (
            <Renglon key={i} titulo={<span className={cn(s.clase !== "persona" && "font-normal text-muted-foreground")}>{CLASE[s.clase]}{s.clase === "persona" && s.canal ? `, ${s.canal.toLowerCase()}` : ""}</span>} lado={dia(s.dia)}>
              <p className={cn("whitespace-pre-line wrap-anywhere", s.clase !== "persona" && "text-muted-foreground")}>{s.observaciones || s.motivo || "Sin texto"}</p>
              {s.senal && <div className="mt-1"><Badge variant="secondary">{MOTIVOS[s.senal]}</Badge></div>}
            </Renglon>
          ))}
        </Seccion>
        {d.totalSeguimientos > d.seguimientos.length && <p className="text-xs text-muted-foreground">Se muestran los {d.seguimientos.length} más recientes de {numero(d.totalSeguimientos)}.</p>}
      </div>

      <Confirmar
        abierto={preguntando} titulo={bloqueado ? "¿Quitar No contactar?" : "¿Marcar No contactar?"} accion={bloqueado ? "Quitar" : "Marcar"} peligro={!bloqueado}
        alConfirmar={() => void bloquear(!bloqueado)} alCerrar={() => setPreguntando(false)}
      >
        {bloqueado
          ? `Las notas anteriores en las que ${telefono(d.telefono)} pidió no ser contactado dejan de contar. Si lo vuelve a pedir, se excluye otra vez.`
          : `${telefono(d.telefono)} sale de la fila y no vuelve a entrar hasta que alguien quite la marca.`}
      </Confirmar>
    </div>
  );
}
