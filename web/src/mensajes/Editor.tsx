import { ArchiveIcon, CircleAlertIcon, CircleCheckIcon, CopyPlusIcon, ImageIcon, SendIcon, SparklesIcon, TriangleAlertIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { type Enfoque, type Hallazgo, MAX_BOTON, MAX_CUERPO, PIE, revisar, type Segmento, VARIABLE } from "../../../servidor/copys/revisar";
import { api } from "../api";
import { useEnvio, useLectura, usePermiso } from "../estado";
import { fechaHora, frase, telefono } from "../formato";
import { Aviso, Confirmar, Elegir, Estado, Pagina, Ventana } from "../piezas";
import { Enlace, ir } from "../ruta";
import { type Conectado, ENTREGA, nombreDe, type Numero } from "../whatsapp/comun";
import { type Arte, type Copy, type Empresa, ENFOQUE, type Equipo, ESTADO_META, Foto, MOTIVO_META, type Plantilla, SEGMENTO } from "./comun";
import { Chat, VistaWhatsApp } from "./VistaWhatsApp";

export function Editor({ id }: { id: number | null }) {
  const equipos = useLectura<{ hoy: string; equipos: Equipo[] }>("/equipos");
  const empresas = useLectura<{ empresas: Empresa[] }>("/empresas");
  const copy = useLectura<{ copy: Copy | null }>(id === null ? "/sesion" : `/copys/${id}`);
  const error = copy.error || equipos.error || empresas.error;
  const volver = <Enlace a="/copys" className={buttonVariants({ variant: "ghost" })}>Todos los copys</Enlace>;
  const titulo = id === null ? "Escribir un copy" : `Copy #${id}`;
  if (error) return <Pagina titulo={titulo} acciones={volver}><Aviso tono="error">{error}</Aviso></Pagina>;
  if (!copy.datos || !equipos.datos || !empresas.datos) return <Pagina titulo={titulo} acciones={volver}><Skeleton className="h-96 rounded-xl" role="status" aria-label="Cargando" /></Pagina>;
  if (!equipos.datos.equipos.length || !empresas.datos.empresas.length) return <Pagina titulo={titulo} acciones={volver}><Aviso tono="ojo">Primero agrega una empresa y un equipo en Equipos.</Aviso></Pagina>;
  return <Mesa titulo={titulo} volver={volver} copy={id === null ? null : copy.datos.copy} hoy={equipos.datos.hoy} equipos={equipos.datos.equipos} empresas={empresas.datos.empresas} alGuardar={(c) => copy.poner({ copy: c })} releer={copy.releer} />;
}

interface Borrador { empresa: number; equipo: number; segmento: Segmento; enfoque: Enfoque; cuerpo: string; botones: string[]; imagen: string | null }
const borradorDe = (c: Copy): Borrador => ({ empresa: c.empresa, equipo: c.equipo, segmento: c.segmento, enfoque: c.enfoque, cuerpo: c.cuerpo, botones: c.botones, imagen: c.imagen });

function Mesa({ titulo, volver, copy, hoy, equipos, empresas, alGuardar, releer }: {
  titulo: string; volver: React.ReactNode; copy: Copy | null; hoy: string; equipos: Equipo[]; empresas: Empresa[]; alGuardar: (c: Copy) => void; releer: () => void;
}) {
  const { admin, edita } = usePermiso();
  const inicial: Borrador = copy ? borradorDe(copy) : { empresa: empresas[0]!.id, equipo: (equipos.find((e) => e.activo) ?? equipos[0]!).id, segmento: "lead", enfoque: "precio", cuerpo: `Hola, ${VARIABLE}:\n\n`, botones: ["Precio del equipo"], imagen: null };
  const [d, setD] = useState(inicial);
  const [precio, setPrecio] = useState(copy?.precio ?? null);
  const [ventana, setVentana] = useState<"imagen" | "mandar" | "archivar">();
  const [probando, setProbando] = useState<Plantilla>();
  const area = useRef<HTMLTextAreaElement>(null);
  const guardando = useEnvio();
  const revisando = useEnvio();
  const poner = (x: Partial<Borrador>) => setD((v) => ({ ...v, ...x }));

  const limpio = { ...d, cuerpo: d.cuerpo.trim(), botones: d.botones.map((b) => b.trim()).filter(Boolean) };
  const cambio = copy === null || JSON.stringify(limpio) !== JSON.stringify(borradorDe(copy));
  const fijo = !edita || (copy !== null && !copy.editable);
  const equipo = equipos.find((e) => e.id === d.equipo)!;
  const hallazgos = revisar({ ...limpio, precio: d.imagen ? precio : null }, equipo, hoy);
  const deIA = cambio ? null : (copy?.revision?.hallazgos ?? null);
  const graves = hallazgos.some((h) => h.grave);

  const guardar = () => guardando.hacer(async () => {
    if (copy) alGuardar((await api<{ copy: Copy }>(`/copys/${copy.id}`, { metodo: "PUT", cuerpo: limpio })).copy);
    else ir(`/copys/${(await api<{ id: number }>("/copys", { metodo: "POST", cuerpo: limpio })).id}`, true);
    toast.success("Copy guardado");
  });
  const conNombre = () => {
    const t = area.current!;
    const [a, b] = [t.selectionStart, t.selectionEnd];
    poner({ cuerpo: d.cuerpo.slice(0, a) + VARIABLE + d.cuerpo.slice(b) });
    requestAnimationFrame(() => {
      t.focus();
      t.setSelectionRange(a + VARIABLE.length, a + VARIABLE.length);
    });
  };

  return (
    <Pagina titulo={titulo} acciones={volver}>
      {copy && !copy.editable && <Aviso tono="ojo">Este mensaje ya está en Meta, así que no se puede cambiar. Para hacer otra versión, duplícalo.</Aviso>}
      {copy?.archivado && <Aviso tono="ojo">Está archivado: no se ofrece para mandar.</Aviso>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <form className="grid min-w-0 gap-6" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
          <fieldset disabled={fijo} className="contents">
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field><FieldLabel htmlFor="equipo">Equipo</FieldLabel><Elegir id="equipo" valor={String(d.equipo)} valores={equipos.filter((e) => e.activo || e.id === d.equipo).map((e) => [String(e.id), frase(e.nombre)])} alCambiar={(v) => poner({ equipo: Number(v) })} /></Field>
                <Field><FieldLabel htmlFor="empresa">Empresa</FieldLabel><Elegir id="empresa" valor={String(d.empresa)} valores={empresas.map((e) => [String(e.id), e.nombre])} alCambiar={(v) => poner({ empresa: Number(v) })} /></Field>
                <Field><FieldLabel htmlFor="segmento">Para quién</FieldLabel><Elegir id="segmento" valor={d.segmento} valores={Object.entries(SEGMENTO)} alCambiar={(v) => poner({ segmento: v as Segmento })} /></Field>
                <Field><FieldLabel htmlFor="enfoque">Con qué abre</FieldLabel><Elegir id="enfoque" valor={d.enfoque} valores={Object.entries(ENFOQUE)} alCambiar={(v) => poner({ enfoque: v as Enfoque })} /></Field>
              </div>
              <Field>
                <div className="flex items-center justify-between gap-2"><FieldLabel htmlFor="cuerpo">Mensaje</FieldLabel>{!fijo && <Button type="button" variant="outline" size="xs" disabled={d.cuerpo.includes(VARIABLE)} onClick={conNombre}>Poner el nombre</Button>}</div>
                <Textarea ref={area} id="cuerpo" rows={11} value={d.cuerpo} onChange={(e) => poner({ cuerpo: e.target.value })} aria-describedby="cuerpo-nota" />
                <FieldDescription id="cuerpo-nota" className="tabular-nums">{d.cuerpo.trim().length} de {MAX_CUERPO} caracteres. {VARIABLE} se cambia por el nombre de cada persona. Al final siempre va «{PIE}».</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="boton0">Botones</FieldLabel>
                <div className="grid gap-2 sm:grid-cols-3">
                  {[0, 1, 2].map((i) => <Input key={i} id={`boton${i}`} aria-label={`Botón ${i + 1}`} maxLength={MAX_BOTON} value={d.botones[i] ?? ""} placeholder={i ? "Opcional" : ""} autoComplete="off" onChange={(e) => poner({ botones: [0, 1, 2].map((k) => (k === i ? e.target.value : (d.botones[k] ?? ""))) })} />)}
                </div>
                <FieldDescription>Hasta {MAX_BOTON} caracteres. Que digan de qué equipo se habla: quien contesta solo ve ese texto.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Imagen</FieldLabel>
                <div className="flex items-center gap-3">
                  {d.imagen && <Foto id={d.imagen} alt="Imagen del mensaje" className="h-20 rounded-lg border" />}
                  <Button type="button" variant="outline" size="sm" onClick={() => setVentana("imagen")}><ImageIcon data-icon="inline-start" />{d.imagen ? "Cambiar" : "Elegir un arte"}</Button>
                  {d.imagen && <Button type="button" variant="ghost" size="sm" onClick={() => { poner({ imagen: null }); setPrecio(null); }}>Quitar</Button>}
                </div>
              </Field>
            </FieldGroup>
          </fieldset>
          {guardando.error && <Aviso tono="error">{guardando.error}</Aviso>}
          <div className="flex flex-wrap items-center gap-2">
            {!fijo && <Button type="submit" disabled={guardando.ocupado || !cambio}>{guardando.ocupado && <Spinner data-icon="inline-start" />}Guardar</Button>}
            {admin && copy && <Button type="button" variant={cambio ? "outline" : "default"} disabled={cambio || graves || copy.archivado} onClick={() => setVentana("mandar")}><SendIcon data-icon="inline-start" />Mandar a Meta</Button>}
            {edita && copy && <Button type="button" variant="outline" disabled={guardando.ocupado || cambio} onClick={() => void guardando.hacer(async () => { ir(`/copys/${(await api<{ id: number }>(`/copys/${copy.id}/duplicar`, { metodo: "POST", cuerpo: {} })).id}`); toast.success("Copia lista para cambiar"); })}><CopyPlusIcon data-icon="inline-start" />Duplicar</Button>}
            {edita && copy && <Button type="button" variant="ghost" className="ml-auto text-muted-foreground" disabled={guardando.ocupado} onClick={() => setVentana("archivar")}><ArchiveIcon data-icon="inline-start" />{copy.archivado ? "Sacar del archivo" : "Archivar"}</Button>}
          </div>
          {copy && copy.plantillas.length > 0 && <EnMeta plantillas={copy.plantillas} alProbar={setProbando} releer={releer} />}
        </form>

        <aside className="grid gap-4 lg:sticky lg:top-20">
          <Card className="gap-0 overflow-hidden py-0"><Chat><VistaWhatsApp cuerpo={d.cuerpo.trim()} botones={limpio.botones} imagen={d.imagen} /></Chat></Card>
          <Card size="sm">
            <CardHeader><CardTitle><h2>Revisión</h2></CardTitle></CardHeader>
            <CardContent className="grid gap-3">
              <Hallazgos lista={hallazgos} bien="Precios, promoción, promesas y formato, en orden." />
              <div className="grid gap-2 border-t pt-3">
                <h3 className="text-xs text-muted-foreground">Segunda lectura de la IA</h3>
                {deIA ? <Hallazgos lista={deIA} bien="No encontró afirmaciones sin respaldo." /> : <p className="text-sm text-muted-foreground">{cambio ? "Guarda los cambios para pedirla." : "Este texto todavía no la tiene."}</p>}
                {revisando.error && <Aviso tono="error">{revisando.error}</Aviso>}
                {edita && copy && !deIA && <Button variant="outline" size="sm" className="justify-self-start" disabled={cambio || revisando.ocupado} onClick={() => void revisando.hacer(async () => alGuardar((await api<{ copy: Copy }>(`/copys/${copy.id}/revisar`, { metodo: "POST", cuerpo: {} })).copy))}>{revisando.ocupado ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}{revisando.ocupado ? "Leyendo…" : "Revisar con IA"}</Button>}
              </div>
            </CardContent>
          </Card>
          {copy && <p className="text-xs text-muted-foreground">{copy.origen === "ia" ? "Escrito por la IA a petición de" : "Escrito por"} {copy.creado_por}, {fechaHora(copy.creado_en)}.</p>}
        </aside>
      </div>

      <ElegirArte abierta={ventana === "imagen"} equipo={d.equipo} elegida={d.imagen} alElegir={(imagen, p) => { poner({ imagen }); setPrecio(p); setVentana(undefined); }} alCerrar={() => setVentana(undefined)} />
      {copy && <Mandar abierta={ventana === "mandar"} c={copy} avisos={[...hallazgos, ...(deIA ?? [])]} sinLectura={!deIA} alMandar={() => { setVentana(undefined); releer(); }} alCerrar={() => setVentana(undefined)} />}
      {copy && (
        <Confirmar
          abierto={ventana === "archivar"} titulo={copy.archivado ? "¿Sacar del archivo?" : "¿Archivar este copy?"} accion={copy.archivado ? "Sacar" : "Archivar"} alCerrar={() => setVentana(undefined)}
          alConfirmar={() => void guardando.hacer(async () => { await api(`/copys/${copy.id}/archivado`, { metodo: "PUT", cuerpo: { archivado: !copy.archivado } }); releer(); })}
        >
          {copy.archivado ? "Vuelve a aparecer con los demás." : "Deja de aparecer en la lista. Si ya está en Meta, ahí sigue igual."}
        </Confirmar>
      )}
      {copy && probando && <ProbarPlantilla p={probando} alCerrar={() => setProbando(undefined)} />}
    </Pagina>
  );
}

function Hallazgos({ lista, bien }: { lista: Hallazgo[]; bien: string }) {
  if (!lista.length) return <p className="flex gap-2 text-sm"><CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />{bien}</p>;
  return (
    <ul className="grid gap-2 text-sm">
      {[...lista].sort((a, b) => Number(b.grave) - Number(a.grave)).map((h, i) => (
        <li key={i} className="flex gap-2">
          {h.grave ? <CircleAlertIcon aria-label="Hay que corregirlo" className="mt-0.5 size-4 shrink-0 text-destructive" /> : <TriangleAlertIcon aria-label="Conviene revisarlo" className="mt-0.5 size-4 shrink-0 text-warning" />}
          <span className="min-w-0 break-words">{h.texto}</span>
        </li>
      ))}
    </ul>
  );
}

function EnMeta({ plantillas, alProbar, releer }: { plantillas: Plantilla[]; alProbar: (p: Plantilla) => void; releer: () => void }) {
  const { admin } = usePermiso();
  const { ocupado, error, hacer } = useEnvio();
  const numeros = useLectura<Conectado>("/numeros").datos?.numeros ?? [];
  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">En Meta</h2>
        {admin && <Button type="button" variant="outline" size="sm" disabled={ocupado} onClick={() => void hacer(async () => { await api("/plantillas/actualizar", { metodo: "POST", cuerpo: {} }); releer(); })}>{ocupado && <Spinner data-icon="inline-start" />}Actualizar</Button>}
      </div>
      {error && <Aviso tono="error">{error}</Aviso>}
      {plantillas.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-3 text-sm">
          <div className="min-w-0 flex-1 basis-60">
            <div className="truncate">{numeros.filter((n) => n.waba_id === p.waba_id).map(nombreDe).join(", ") || "Número desconectado"}</div>
            <div className="truncate font-mono text-xs text-muted-foreground" title={p.nombre}>{p.nombre}</div>
            {p.estado === "REJECTED" && <div className="text-destructive">{MOTIVO_META[p.motivo ?? ""] ?? `Motivo de Meta: ${p.motivo ?? "no lo dijo"}.`}</div>}
          </div>
          <Estado tono={ESTADO_META[p.estado]?.[1] ?? "nada"}>{ESTADO_META[p.estado]?.[0] ?? p.estado}</Estado>
          {admin && p.estado === "APPROVED" && <Button type="button" size="sm" variant="outline" onClick={() => alProbar(p)}>Probar en mi teléfono</Button>}
        </div>
      ))}
    </section>
  );
}

function Mandar({ abierta, c, avisos, sinLectura, alMandar, alCerrar }: { abierta: boolean; c: Copy; avisos: Hallazgo[]; sinLectura: boolean; alMandar: () => void; alCerrar: () => void }) {
  const { datos } = useLectura<Conectado>("/numeros");
  const { ocupado, error, hacer } = useEnvio();
  const [numero, setNumero] = useState("");
  const vivas = new Set(c.plantillas.filter((p) => !["REJECTED", "DELETED"].includes(p.estado)).map((p) => p.waba_id));
  const libres = (datos?.numeros ?? []).filter((n) => !vivas.has(n.waba_id));
  const elegido = numero || libres[0]?.id || "";
  const mandar = async () => {
    if (!(await hacer(() => api("/plantillas", { metodo: "POST", cuerpo: { copy: c.id, numero: elegido } })))) return;
    toast.success("Meta ya la está revisando");
    alMandar();
  };
  return (
    <Ventana
      abierta={abierta} titulo="Mandar a revisión de Meta" bajada="Meta revisa el texto y la imagen, casi siempre en menos de un día. Esto no le envía nada a ningún cliente." accion={libres.length ? "Mandar a revisión" : undefined}
      ocupado={ocupado} error={error} alGuardar={() => void mandar()} alCerrar={alCerrar}
    >
      {avisos.length > 0 && <div className="grid gap-2 rounded-lg border p-3"><h3 className="text-sm font-medium">Antes de mandarlo</h3><Hallazgos lista={avisos} bien="" /></div>}
      {sinLectura && <Aviso tono="ojo">Este texto no tiene la segunda lectura de la IA. Léelo con calma: lo que se aprueba es lo que se manda.</Aviso>}
      {datos && !libres.length && <Aviso tono="ojo">{datos.numeros.length ? "Ya está en las cuentas de todos tus números." : "Primero conecta un número en la sección Números."}</Aviso>}
      {libres.length > 0 && (
        <Field>
          <FieldLabel htmlFor="m-numero">Número que lo va a usar</FieldLabel>
          <Elegir id="m-numero" valor={elegido} valores={libres.map((n: Numero) => [n.id, `${nombreDe(n)} (${n.telefono})`])} alCambiar={setNumero} />
          <FieldDescription>Queda disponible para todos los números de esa misma cuenta de WhatsApp.</FieldDescription>
        </Field>
      )}
    </Ventana>
  );
}

interface Prueba { mensajes: { telefono: string; nombre: string | null; fecha: string }[]; enviados: { id: string; telefono: string; estado: string; error: string | null; fecha: string }[] }

function ProbarPlantilla({ p, alCerrar }: { p: Plantilla; alCerrar: () => void }) {
  const numeros = (useLectura<Conectado>("/numeros").datos?.numeros ?? []).filter((n) => n.waba_id === p.waba_id);
  const [cual, setCual] = useState("");
  const n = numeros.find((x) => x.id === cual) ?? numeros[0];
  return (
    <Ventana abierta titulo="Probar en mi teléfono" bajada="Te llega tal como la vería un cliente. Meta la cobra como un mensaje de publicidad normal." alCerrar={alCerrar}>
      {numeros.length > 1 && <Field><FieldLabel htmlFor="p-numero">Desde</FieldLabel><Elegir id="p-numero" valor={n!.id} valores={numeros.map((x) => [x.id, nombreDe(x)])} alCambiar={setCual} /></Field>}
      {n ? <Recientes key={n.id} n={n} p={p} /> : <p className="text-sm text-muted-foreground">Ningún número conectado usa esta cuenta.</p>}
    </Ventana>
  );
}

function Recientes({ n, p }: { n: Numero; p: Plantilla }) {
  const { datos, releer } = useLectura<Prueba>(`/numeros/${n.id}/prueba`);
  const { ocupado, error, hacer } = useEnvio();
  return (
    <div className="grid gap-3 text-sm">
      <p className="text-muted-foreground tabular-nums">Solo se puede mandar a quien le escribió a {n.telefono} en las últimas 24 horas. Si no ves tu teléfono, mándale «hola» y elige Actualizar.</p>
      {error && <Aviso tono="error">{error}</Aviso>}
      {datos?.mensajes.map((m) => (
        <div key={m.telefono} className="flex items-center gap-2 rounded-lg border p-2">
          <div className="min-w-0 flex-1"><div className="truncate">{m.nombre ?? "Sin nombre"}</div><div className="text-xs text-muted-foreground tabular-nums">{telefono(m.telefono)}</div></div>
          <Button type="button" size="sm" disabled={ocupado} onClick={() => void hacer(async () => { await api(`/plantillas/${p.id}/prueba`, { metodo: "POST", cuerpo: { numero: n.id, telefono: m.telefono } }); toast.success("Enviada a tu WhatsApp"); releer(); })}>Mandarme la prueba</Button>
        </div>
      ))}
      {datos?.enviados.slice(0, 3).map((m) => <div key={m.id} className="flex flex-wrap items-center gap-2 tabular-nums"><Estado tono={ENTREGA[m.estado]?.[1] ?? "nada"}>{ENTREGA[m.estado]?.[0] ?? m.estado}</Estado><span className="text-muted-foreground">{telefono(m.telefono)} · {fechaHora(m.fecha)}</span>{m.error && <span className="w-full text-destructive">{m.error}</span>}</div>)}
      <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={releer}>Actualizar</Button>
    </div>
  );
}

function ElegirArte({ abierta, equipo, elegida, alElegir, alCerrar }: { abierta: boolean; equipo: number; elegida: string | null; alElegir: (imagen: string, precio: number | null) => void; alCerrar: () => void }) {
  const { datos, error } = useLectura<{ artes: Arte[] }>("/artes");
  const artes = [...(datos?.artes ?? [])].sort((a, b) => Number(b.equipo === equipo) - Number(a.equipo === equipo));
  return (
    <Ventana abierta={abierta} ancha titulo="Elegir un arte" bajada="Primero salen los de este equipo." error={error} alCerrar={alCerrar}>
      {datos && !artes.length && <p className="text-sm text-muted-foreground">Todavía no hay artes. <Enlace a="/artes" className="font-medium text-primary underline underline-offset-4">Crear el primero</Enlace></p>}
      <ul className="grid gap-4">
        {artes.map((a) => (
          <li key={a.id} className="grid gap-2">
            <div className="text-sm"><span className="font-medium">{a.nombre}</span><span className="text-muted-foreground">{a.equipo_nombre && ` · ${frase(a.equipo_nombre)}`}</span>{a.aviso && <span className="text-destructive"> · {a.aviso}</span>}</div>
            <div className="flex flex-wrap items-end gap-3">
              {([["cuadrada", a.cuadrado], ["horizontal", a.horizontal]] as const).map(([forma, i]) => i && (
                <button key={forma} type="button" aria-pressed={i === elegida} aria-label={`${a.nombre}, ${forma}`} onClick={() => alElegir(i, a.precio)} className="overflow-hidden rounded-lg border outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary"><Foto id={i} alt="" className="h-32" /></button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Ventana>
  );
}
