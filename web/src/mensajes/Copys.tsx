import { MessageSquarePlusIcon, SparklesIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { Segmento } from "../../../servidor/copys/revisar";
import { api } from "../api";
import { useEnvio, useLectura, usePermiso } from "../estado";
import { cuantos, frase } from "../formato";
import { Aviso, Buscador, Elegir, Estado, Filtro, Filtros, Pagina, Vacio, Ventana } from "../piezas";
import { Enlace, ir, ponerConsulta, useRuta } from "../ruta";
import { type Copy, type Empresa, ENFOQUE, type Equipo, ESTADO_META, SEGMENTO } from "./comun";
import { Editor } from "./Editor";
import { Chat, VistaWhatsApp } from "./VistaWhatsApp";

const ESTADOS: [string, string][] = [["borrador", "Borrador"], ["revision", "En revisión de Meta"], ["aprobado", "Aprobado"], ["rechazado", "Rechazado o en pausa"], ["archivado", "Archivado"]];

export function Copys() {
  const { camino } = useRuta();
  const [, , cual] = camino.split("/");
  return cual ? <Editor key={cual} id={cual === "nuevo" ? null : Number(cual)} /> : <Galeria />;
}

/** Lo que falta arreglar y el estado en Meta, en una o dos etiquetas. */
export function Situacion({ c }: { c: Copy }) {
  const graves = c.hallazgos.filter((h) => h.grave).length + (c.revision?.hallazgos.filter((h) => h.grave).length ?? 0);
  const estados = [...new Set(c.plantillas.map((p) => p.estado))];
  return (
    <>
      {estados.length ? estados.map((e) => <Estado key={e} tono={ESTADO_META[e]?.[1] ?? "nada"}>{ESTADO_META[e]?.[0] ?? e}</Estado>) : <Estado tono="nada">Borrador</Estado>}
      {graves > 0 && <Estado tono="mal">{cuantos(graves, "problema", "problemas")}</Estado>}
    </>
  );
}

function Galeria() {
  const { consulta } = useRuta();
  const { edita } = usePermiso();
  const busqueda = [...consulta].filter(([k]) => k !== "crear").map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  const { datos, error } = useLectura<{ copys: Copy[] }>(`/copys?${busqueda}`);
  const equipos = useLectura<{ equipos: Equipo[] }>("/equipos").datos?.equipos;
  const empresas = useLectura<{ empresas: Empresa[] }>("/empresas").datos?.empresas;
  const creando = consulta.get("crear") === "si";
  const setCreando = (a: boolean) => ponerConsulta({ crear: a ? "si" : null }, true);
  const valor = (k: string) => consulta.get(k) ?? "";
  const listo = equipos?.some((e) => e.activo) && empresas?.length;
  const faltan = equipos && empresas && !listo;
  return (
    <Pagina
      titulo="Copys"
      acciones={edita && listo && <>
        <Button variant="outline" onClick={() => ir("/copys/nuevo")}><MessageSquarePlusIcon data-icon="inline-start" />Escribir uno</Button>
        <Button onClick={() => setCreando(true)}><SparklesIcon data-icon="inline-start" />Crear con IA</Button>
      </>}
    >
      {(busqueda !== "" || Boolean(datos?.copys.length)) && <Filtros buscador={<Buscador valor={valor("texto")} pista="Palabra del mensaje" alCambiar={(t) => ponerConsulta({ texto: t }, true)} />} activos={["segmento", "equipo", "estado"].filter(valor).length} alLimpiar={() => ir("/copys")}>
        <Filtro titulo="Para" todos="Para todos" valor={valor("segmento")} valores={Object.entries(SEGMENTO)} alElegir={(v) => ponerConsulta({ segmento: v })} />
        <Filtro titulo="Equipo" todos="Todos los equipos" valor={valor("equipo")} valores={(equipos ?? []).map((e) => [String(e.id), frase(e.nombre)])} alElegir={(v) => ponerConsulta({ equipo: v })} />
        <Filtro titulo="Estado" todos="Todos los estados" valor={valor("estado")} valores={ESTADOS} alElegir={(v) => ponerConsulta({ estado: v })} />
      </Filtros>}
      {error && <Aviso tono="error">{error}</Aviso>}
      {!datos && !error && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Cargando">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-96 rounded-xl" />)}</div>}
      {datos?.copys.length === 0 && (busqueda
        ? <Vacio icono={<MessageSquarePlusIcon />} titulo="Ningún copy coincide" accion={<Button variant="outline" onClick={() => ir("/copys")}>Quitar filtros</Button>} />
        : (
          <Vacio
            icono={<MessageSquarePlusIcon />} titulo={faltan ? "Primero agrega una empresa y un equipo" : "Todavía no hay copys"}
            accion={faltan ? <Enlace a="/equipos" className={buttonVariants()}>Ir a Equipos</Enlace> : edita && listo && <Button onClick={() => setCreando(true)}>Crear con IA</Button>}
          >
            {faltan ? "De ahí salen los precios y lo que un mensaje puede decir." : "Elige un equipo y a quién le vas a escribir: salen tres mensajes distintos para comparar."}
          </Vacio>
        ))}
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {datos?.copys.map((c) => (
          <Enlace key={c.id} a={`/copys/${c.id}`} className="grid overflow-hidden rounded-xl bg-card text-sm ring-1 ring-foreground/10 outline-none hover:ring-foreground/25 focus-visible:ring-3 focus-visible:ring-ring/50">
            <span className="grid gap-2 border-b p-3">
              <span className="flex items-baseline justify-between gap-2"><span className="truncate font-medium">{frase(c.equipo_nombre)}</span><span className="shrink-0 text-xs text-muted-foreground tabular-nums">#{c.id}</span></span>
              <span className="truncate text-xs text-muted-foreground">{SEGMENTO[c.segmento]} · {ENFOQUE[c.enfoque]} · {c.empresa_nombre}</span>
              <span className="flex flex-wrap gap-1.5"><Situacion c={c} />{c.archivado && <Badge variant="secondary">Archivado</Badge>}</span>
            </span>
            <Chat><VistaWhatsApp cuerpo={c.cuerpo} botones={c.botones} imagen={c.imagen} corta /></Chat>
          </Enlace>
        ))}
      </div>
      {listo && <Crear abierta={creando} equipos={equipos!.filter((e) => e.activo)} empresas={empresas!} alCerrar={() => setCreando(false)} />}
    </Pagina>
  );
}

function Crear({ abierta, equipos, empresas, alCerrar }: { abierta: boolean; equipos: Equipo[]; empresas: Empresa[]; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const [empresa, setEmpresa] = useState(String(empresas[0]!.id));
  const [equipo, setEquipo] = useState(String(equipos[0]!.id));
  const [segmento, setSegmento] = useState<Segmento>("lead");
  const elegido = equipos.find((e) => String(e.id) === equipo);
  const crear = async (d: FormData) => {
    const bien = await hacer(async () => {
      const r = await api<{ ids: number[] }>("/copys/generar", { metodo: "POST", cuerpo: { empresa: Number(empresa), equipo: Number(equipo), segmento, indicaciones: d.get("indicaciones") } });
      toast.success(`${cuantos(r.ids.length, "mensaje listo", "mensajes listos")} para revisar`);
    });
    if (!bien) return;
    // Aparecen primero; la consulta nueva obliga a leer la lista otra vez.
    ir(`/copys?equipo=${equipo}&segmento=${segmento}&t=${Date.now()}`);
  };
  return (
    <Ventana
      abierta={abierta} titulo="Crear con IA" bajada="Salen tres mensajes distintos: uno abre con el precio, otro con una ventaja y otro con una pregunta." accion={ocupado ? "Escribiendo y revisando…" : "Crear tres mensajes"}
      ocupado={ocupado} error={error} alGuardar={(d) => void crear(d)} alCerrar={() => !ocupado && alCerrar()}
    >
      <FieldGroup>
        <Field><FieldLabel htmlFor="c-equipo">Equipo</FieldLabel><Elegir id="c-equipo" valor={equipo} valores={equipos.map((e) => [String(e.id), frase(e.nombre)])} alCambiar={setEquipo} /></Field>
        {elegido && !elegido.se_puede_decir && <Aviso tono="ojo">Este equipo no tiene qué se puede decir de él, así que los mensajes saldrán muy generales.</Aviso>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field><FieldLabel htmlFor="c-segmento">Para quién</FieldLabel><Elegir id="c-segmento" valor={segmento} valores={Object.entries(SEGMENTO)} alCambiar={(v) => setSegmento(v as Segmento)} /></Field>
          <Field><FieldLabel htmlFor="c-empresa">Empresa</FieldLabel><Elegir id="c-empresa" valor={empresa} valores={empresas.map((e) => [String(e.id), e.nombre])} alCambiar={setEmpresa} /></Field>
        </div>
        <Field>
          <FieldLabel htmlFor="indicaciones">Indicaciones (opcional)</FieldLabel>
          <Textarea id="indicaciones" name="indicaciones" rows={3} maxLength={600} placeholder="Va para ginecólogos que ya tienen un equipo fijo." />
          <FieldDescription>Tarda cerca de un minuto: los escribe, comprueba precios y promesas, y los vuelve a leer.</FieldDescription>
        </Field>
      </FieldGroup>
    </Ventana>
  );
}
