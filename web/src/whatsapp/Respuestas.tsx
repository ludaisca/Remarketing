import { MessageCircleReplyIcon } from "lucide-react";
import { cn } from "cn";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type Tipo } from "../api";
import { useEnvio, useLectura, usePermiso } from "../estado";
import { fechaHora, telefono, titulo } from "../formato";
import { Aviso, Buscador, Cajon, Confirmar, Estado, EtiquetaTipo, Filtro, Pagina, Paginas, useUltimo, Vacio } from "../piezas";
import { ir, ponerConsulta, useRuta } from "../ruta";
import { type Columna, Doble, Tabla } from "../Tabla";
import { type Conectado, contenido, ENTREGA, nombreDe } from "./comun";

interface Fila { numero_id: string; numero: string; telefono: string; nombre: string | null; tipo: string; texto: string | null; fecha: string; segmento: Tipo | null; baja: boolean }
interface Mensaje { id: string; entra: boolean; tipo: string; texto: string | null; baja: boolean; prueba: boolean; estado: string | null; error: string | null; fecha: string }

const llave = (f: Fila) => `${f.numero_id}/${f.telefono}`;
const COLUMNAS: Columna<Fila>[] = [
  { titulo: "Persona", ver: (f) => <Doble arriba={<span className="font-medium">{titulo(f.nombre)}</span>} abajo={telefono(f.telefono)} /> },
  { titulo: "Último mensaje", ver: (f) => <span title={f.texto ?? undefined}>{contenido(f)}</span>, desde: "sm", clase: "max-w-64 @5xl/tabla:max-w-md" },
  { titulo: "Tipo", ver: (f) => (f.segmento ? <EtiquetaTipo tipo={f.segmento} /> : "—"), desde: "lg" },
  { titulo: "Situación", ver: (f) => (f.baja ? <Estado tono="mal">No contactar</Estado> : "—"), desde: "md" },
  { titulo: "Número", ver: (f) => f.numero, desde: "lg", clase: "max-w-40" },
  { titulo: "Recibido", ver: (f) => fechaHora(f.fecha), desde: "sm", numero: true },
];

export function Respuestas() {
  const { consulta } = useRuta();
  const busqueda = consulta.toString();
  const numeros = useLectura<Conectado>("/numeros").datos?.numeros ?? [];
  const { datos: r, error, cargando, releer } = useLectura<{ total: number; pagina: number; porPagina: number; filas: Fila[] }>(`/respuestas?${busqueda}`);
  const [abierto, setAbierto] = useState<Fila>();
  const visto = useUltimo(abierto);
  const valor = (k: string) => consulta.get(k) ?? "";
  const conFiltros = [...consulta.keys()].some((k) => k !== "pagina");
  const limpiar = () => ir("/respuestas");
  const lugar = r?.filas.findIndex((f) => abierto && llave(f) === llave(abierto)) ?? -1;
  const mover = (pasos: number) => {
    const otra = lugar < 0 ? undefined : r?.filas[lugar + pasos];
    return otra && (() => setAbierto(otra));
  };
  return (
    <Pagina titulo="Respuestas" fija>
      <div role="search" className="flex flex-wrap items-center gap-2">
        <Buscador valor={valor("texto")} pista="Teléfono o palabra" alCambiar={(t) => ponerConsulta({ texto: t }, true)} />
        <Filtro titulo="Número" todos="Todos los números" valor={valor("numero")} valores={numeros.map((n) => [n.id, nombreDe(n)])} alElegir={(v) => ponerConsulta({ numero: v })} />
        <Filtro titulo="Mensajes" todos="Todos los mensajes" valor={valor("solo")} valores={[["bajas", "Solo bajas"]]} alElegir={(v) => ponerConsulta({ solo: v })} />
        {conFiltros && <Button variant="ghost" onClick={limpiar}>Quitar filtros</Button>}
      </div>
      <p className="text-sm text-muted-foreground">Aquí se leen. Mientras se cambia de sistema, se siguen contestando en WAB.</p>
      {error && <Aviso tono="error">{error}</Aviso>}
      <Tabla
        nombre="Respuestas" columnas={COLUMNAS} filas={r?.filas} clave={llave} abierta={abierto && llave(abierto)} alAbrir={(f) => () => setAbierto(f)} resumen={contenido}
        cargando={cargando} pagina={busqueda}
        vacio={conFiltros
          ? <Vacio icono={<MessageCircleReplyIcon />} titulo="Ningún mensaje coincide" accion={<Button variant="outline" onClick={limpiar}>Quitar filtros</Button>} />
          : <Vacio icono={<MessageCircleReplyIcon />} titulo="Todavía no llega ningún mensaje">Aparecen aquí cuando alguien le escribe a un número conectado.</Vacio>}
      />
      {r && <Paginas {...r} alCambiar={(p) => ponerConsulta({ pagina: p > 1 ? String(p) : null })} />}
      <Cajon abierto={abierto !== undefined} titulo={titulo(visto?.nombre)} bajada={visto && `${telefono(visto.telefono)} · ${visto.numero}`} alCerrar={() => setAbierto(undefined)} anterior={mover(-1)} siguiente={mover(1)}>
        {visto && <Conversacion key={llave(visto)} f={visto} alCambiar={() => { releer(); setAbierto(undefined); }} />}
      </Cajon>
    </Pagina>
  );
}

function Conversacion({ f, alCambiar }: { f: Fila; alCambiar: () => void }) {
  const { edita } = usePermiso();
  const { datos, error } = useLectura<{ mensajes: Mensaje[] }>(`/respuestas/${llave(f)}`);
  const { ocupado, error: falla, hacer } = useEnvio();
  const [preguntando, setPreguntando] = useState(false);
  const bloquear = () => hacer(async () => {
    await api(`/seleccion/bloqueo/${f.telefono}`, { metodo: "PUT", cuerpo: { activo: true } });
    toast.success("Marcado como No contactar");
    alCambiar();
  });
  return (
    <>
      {(error || falla) && <Aviso tono="error">{error || falla}</Aviso>}
      {!datos && !error && <Skeleton className="h-40" />}
      <ol className="grid gap-2">
        {datos?.mensajes.map((m) => (
          <li key={m.id} className={cn("grid max-w-[85%] gap-0.5 rounded-xl px-3 py-2 text-sm", m.entra ? "justify-self-start rounded-bl-sm bg-muted" : "justify-self-end rounded-br-sm bg-primary/10")}>
            <span className="break-words whitespace-pre-wrap">{contenido(m)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{fechaHora(m.fecha)}{m.prueba && " · Prueba"}{m.baja && " · Pidió la baja"}{m.estado && ` · ${ENTREGA[m.estado]?.[0] ?? m.estado}`}</span>
            {m.error && <span className="text-xs text-destructive">{m.error}</span>}
          </li>
        ))}
      </ol>
      {edita && !f.baja && /^\d{10}$/.test(f.telefono) && <Button variant="outline" className="justify-self-start self-start" disabled={ocupado} onClick={() => setPreguntando(true)}>Marcar No contactar</Button>}
      <Confirmar abierto={preguntando} titulo="¿Marcar No contactar?" accion="Marcar" peligro alConfirmar={() => void bloquear()} alCerrar={() => setPreguntando(false)}>
        No se le volverá a escribir desde ningún número. Se puede quitar después en No contactar.
      </Confirmar>
    </>
  );
}
