import { MessageSquareTextIcon, PencilIcon, SendIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Segmento } from "../../../servidor/copys/revisar";
import { api } from "../api";
import { useEnvio, useLectura, usePermiso } from "../estado";
import { cuantos, frase, telefono } from "../formato";
import { SEGMENTO } from "../mensajes/comun";
import { Chat, VistaWhatsApp } from "../mensajes/VistaWhatsApp";
import { Aviso, Elegir, Estado, Pagina, useUltimo, Vacio, Ventana } from "../piezas";
import { Enlace } from "../ruta";
import type { MensajeDeEnvio, Mensajes as Datos, Valor } from "./comun";
import { porcentaje } from "./comun";

type Abierto = { que: "preparar" | "probar"; m: MensajeDeEnvio };

export function Mensajes() {
  const { datos, error, poner } = useLectura<Datos>("/envios/mensajes");
  const [abierto, setAbierto] = useState<Abierto>();
  const visto = useUltimo(abierto);
  const cerrar = () => setAbierto(undefined);
  const copys = <Enlace a="/copys" className={buttonVariants({ variant: "outline" })}>Ir a Copys</Enlace>;
  return (
    <Pagina titulo="Mensajes que salen" acciones={datos && datos.mensajes.length > 0 && copys}>
      {error && <Aviso tono="error">{error}</Aviso>}
      {!datos && !error && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Cargando">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-96 rounded-xl" />)}</div>}
      {datos && !datos.mensajes.length && (
        <Vacio icono={<MessageSquareTextIcon />} titulo="Todavía no hay mensajes aprobados" accion={datos.numeros.length ? copys : <Enlace a="/numeros" className={buttonVariants()}>Conectar un número</Enlace>}>
          {datos.numeros.length ? "Escribe uno en Copys y mándalo a revisión. Si usas Colibly, aquí salen las plantillas que Meta ya te aprobó ahí." : "Aquí aparecen los que Meta ya aprobó para los números conectados."}
        </Vacio>
      )}
      {datos && datos.mensajes.length > 0 && <p className="max-w-3xl text-sm text-muted-foreground">Solo salen los que enciendas aquí. A cada persona le toca uno de su equipo y de su etapa; si hay varios, se alternan.</p>}
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">{datos?.mensajes.map((m) => <Tarjeta key={m.clave} m={m} d={datos} poner={poner} abrir={setAbierto} />)}</div>
      {datos && visto?.que === "preparar" && <Preparar key={`${visto.m.clave}${abierto ? "a" : "c"}`} abierta={abierto !== undefined} m={visto.m} d={datos} poner={poner} alCerrar={cerrar} />}
      {datos && abierto?.que === "probar" && <Probar m={abierto.m} d={datos} alCerrar={cerrar} />}
    </Pagina>
  );
}

function Tarjeta({ m, d, poner, abrir }: { m: MensajeDeEnvio; d: Datos; poner: (d: Datos) => void; abrir: (a: Abierto) => void }) {
  const { admin } = usePermiso();
  const { ocupado, error, hacer } = useEnvio();
  const usar = (si: boolean) => {
    if (si && m.via === "colibly") return abrir({ que: "preparar", m });
    void hacer(async () => poner(await api(`/envios/mensajes/${m.clave}`, { metodo: "PUT", cuerpo: { usar: si, segmentos: m.segmentos, familia: m.familia, valores: m.valores } })));
  };
  const para = [m.segmentos.map((s) => SEGMENTO[s]).join(", "), m.familia ?? (m.via === "colibly" && m.segmentos.length ? "Cualquier equipo" : "")].filter(Boolean).join(" · ");
  // A una de Colibly que nadie ha preparado le falta eso, no es un problema.
  const porPreparar = m.via === "colibly" && !m.segmentos.length && (m.campos.length > 0 || !m.estorba);
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b py-3">
        <CardTitle><h2 className="truncate">{m.equipo ? frase(m.equipo) : m.plantilla}</h2></CardTitle>
        <CardDescription className="truncate">{para || "Falta decir a quién va"}</CardDescription>
        <div className="flex flex-wrap gap-1.5">
          <Estado tono={m.usar && !m.estorba ? "bien" : m.estorba && !porPreparar ? "mal" : "nada"}>{m.usar && !m.estorba ? "Sale en los envíos" : m.estorba && !porPreparar ? "No puede salir" : "No se usa"}</Estado>
          {m.via === "colibly" && <Estado tono="azul">Colibly</Estado>}
          {m.categoria && m.categoria.toUpperCase() !== "MARKETING" && <Estado tono="nada">{m.categoria.toUpperCase() === "UTILITY" ? "Utilidad" : frase(m.categoria)}</Estado>}
        </div>
      </CardHeader>
      <Chat><VistaWhatsApp cuerpo={m.ejemplo} botones={m.botones} imagen={m.imagen} corta sinPie={m.via === "colibly"} /></Chat>
      <CardContent className="grid gap-2 border-t py-3 text-sm">
        {m.estorba && !porPreparar && <Aviso tono="error">{m.estorba}</Aviso>}
        <p className="text-muted-foreground tabular-nums">{m.mandados ? `${cuantos(m.mandados, "mandado", "mandados")}, ${cuantos(m.respondieron, "respondió", "respondieron")} (${porcentaje(m.respondieron, m.mandados)})` : "Todavía no se manda a nadie"}</p>
        <p className="truncate text-xs text-muted-foreground">{d.numeros.filter((n) => m.numeros.includes(n.id)).map((n) => n.nombre).join(", ")}</p>
        {error && <Aviso tono="error">{error}</Aviso>}
      </CardContent>
      <CardFooter className="mt-auto flex-wrap justify-between gap-2 py-2.5">
        {admin ? <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={m.usar} disabled={ocupado || (!m.usar && m.estorba !== null && !porPreparar && m.campos.length === 0)} onCheckedChange={usar} />Usar</label> : <span />}
        {m.copy && <Enlace a={`/copys/${m.copy}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>Ver el copy</Enlace>}
        {admin && m.via === "colibly" && (m.campos.length > 0 || !m.estorba) && (
          <span className="flex gap-1">
            {!m.estorba && <Button variant="ghost" size="sm" onClick={() => abrir({ que: "probar", m })}><SendIcon data-icon="inline-start" />Probar</Button>}
            <Button variant="ghost" size="sm" onClick={() => abrir({ que: "preparar", m })}><PencilIcon data-icon="inline-start" />Preparar</Button>
          </span>
        )}
      </CardFooter>
    </Card>
  );
}

const DE: [Valor["de"], string][] = [["nombre", "El nombre de la persona"], ["equipo", "El equipo que le interesa"], ["texto", "Siempre el mismo texto"]];
const DONDE: Record<string, string> = { header: "en el título", button: "en el botón" };
// Como lo dice el servidor al mandarlo.
const muestra = (v: Valor | undefined, familia: string | null, label: string) => (v?.de === "nombre" ? "Laura" : v?.de === "equipo" ? (familia?.toLowerCase() ?? "ultrasonido") : v?.texto || label);

function Preparar({ abierta, m, d, poner, alCerrar }: { abierta: boolean; m: MensajeDeEnvio; d: Datos; poner: (d: Datos) => void; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const [segmentos, setSegmentos] = useState<Segmento[]>(m.segmentos);
  const [familia, setFamilia] = useState(m.familia ?? "");
  const [valores, setValores] = useState<Record<string, Valor>>(() => Object.fromEntries(m.campos.map((c, i) => [c.key, m.valores[c.key] ?? { de: i === 0 ? "nombre" : "texto", texto: "" }])));
  const poderValor = (k: string, v: Partial<Valor>) => setValores((a) => ({ ...a, [k]: { ...a[k]!, ...v } }));
  const texto = m.campos.reduce((t, c) => (c.tipo === "body" ? t.replaceAll(c.label, muestra(valores[c.key], familia || null, c.label)) : t), m.cuerpo);
  const guardar = async () => {
    if (!(await hacer(async () => poner(await api(`/envios/mensajes/${m.clave}`, { metodo: "PUT", cuerpo: { usar: true, segmentos, familia: familia || null, valores } }))))) return;
    toast.success("Este mensaje ya sale en los envíos");
    alCerrar();
  };
  return (
    <Ventana abierta={abierta} ancha titulo={`Preparar ${m.plantilla}`} bajada="Di a quién va y con qué se llena cada espacio. Guardar no manda nada." accion="Guardar y usar" ocupado={ocupado} error={error} alGuardar={() => void guardar()} alCerrar={alCerrar}>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_18rem]">
        <FieldGroup>
          <FieldSet>
            <FieldLegend variant="label">A quién va</FieldLegend>
            <ToggleGroup multiple variant="outline" className="w-full flex-wrap" value={segmentos} onValueChange={(v) => setSegmentos(v as Segmento[])}>
              {(Object.keys(SEGMENTO) as Segmento[]).map((s) => <ToggleGroupItem key={s} value={s} className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">{SEGMENTO[s]}</ToggleGroupItem>)}
            </ToggleGroup>
          </FieldSet>
          <Field>
            <FieldLabel htmlFor="c-familia">Equipo del que habla</FieldLabel>
            <Elegir id="c-familia" valor={familia} valores={[["", "Cualquiera: el texto sirve para todos"], ...d.familias.map((f): [string, string] => [f, f])]} alCambiar={setFamilia} />
            <FieldDescription>Si nombra un equipo, elígelo: solo le llegará a quien preguntó por ese.</FieldDescription>
          </Field>
          {m.campos.map((c, i) => (
            <Field key={c.key}>
              <FieldLabel htmlFor={`v-${i}`}>Espacio {c.label} {DONDE[c.tipo]}</FieldLabel>
              <Elegir id={`v-${i}`} valor={valores[c.key]!.de} valores={DE} alCambiar={(v) => poderValor(c.key, { de: v as Valor["de"] })} />
              {valores[c.key]!.de === "texto" && <Input aria-label={`Texto para ${c.label}`} value={valores[c.key]!.texto ?? ""} maxLength={300} required placeholder={c.ejemplo ?? undefined} onChange={(e) => poderValor(c.key, { texto: e.target.value })} />}
            </Field>
          ))}
          <Aviso tono="ojo">Colibly no dice si esta plantilla le da a la persona una forma de dejar de recibir mensajes. Compruébalo antes de usarla: sin eso la gente reporta el número.</Aviso>
        </FieldGroup>
        <div className="overflow-hidden rounded-lg self-start"><Chat><VistaWhatsApp cuerpo={texto} botones={[]} imagen={null} sinPie /></Chat></div>
      </div>
    </Ventana>
  );
}

interface Recientes { mensajes: { telefono: string; nombre: string | null }[] }

function Probar({ m, d, alCerrar }: { m: MensajeDeEnvio; d: Datos; alCerrar: () => void }) {
  const suyos = d.numeros.filter((n) => m.numeros.includes(n.id));
  const [cual, setCual] = useState(suyos[0]!.id);
  const { datos, releer } = useLectura<Recientes>(`/numeros/${cual}/prueba`);
  const { ocupado, error, hacer } = useEnvio();
  return (
    <Ventana abierta titulo="Probar en mi teléfono" bajada="Te llega tal como la vería un cliente. Meta la cobra como un mensaje normal." error={error} alCerrar={alCerrar}>
      {suyos.length > 1 && <Field><FieldLabel htmlFor="t-numero">Desde</FieldLabel><Elegir id="t-numero" valor={cual} valores={suyos.map((n) => [n.id, n.nombre])} alCambiar={setCual} /></Field>}
      <p className="text-sm text-muted-foreground">Solo se puede mandar a quien le escribió a este número en las últimas 24 horas. Si no ves tu teléfono, mándale «hola» y elige Actualizar.</p>
      {datos?.mensajes.map((x) => (
        <div key={x.telefono} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
          <div className="min-w-0 flex-1"><div className="truncate">{x.nombre ?? "Sin nombre"}</div><div className="text-xs text-muted-foreground tabular-nums">{telefono(x.telefono)}</div></div>
          <Button type="button" size="sm" disabled={ocupado} onClick={() => void hacer(async () => { await api(`/envios/mensajes/${m.clave}/prueba`, { metodo: "POST", cuerpo: { numero: cual, telefono: x.telefono } }); toast.success("Enviada a tu WhatsApp"); })}>Mandarme la prueba</Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={releer}>Actualizar</Button>
    </Ventana>
  );
}
