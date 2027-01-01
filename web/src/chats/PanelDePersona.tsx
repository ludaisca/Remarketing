import { BanIcon, CheckIcon, ChevronRightIcon, PlusIcon, SparklesIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { api } from "../api";
import { mensajeDe, useEnvio, useLectura, usePermiso } from "../estado";
import { Expediente } from "../Expediente";
import { diaCalendario, fechaHora, frase, telefono, titulo } from "../formato";
import { Aviso, Cajon, Confirmar, Dato, EtiquetaTipo, sinAcentos } from "../piezas";
import { TURNOS } from "../reglas-texto";
import { type Etiqueta, EtiquetaNivel, Marca, type Persona } from "./comun";

const Parte = ({ titulo: t, accion, children }: { titulo: string; accion?: ReactNode; children: ReactNode }) => (
  <section className="grid gap-2.5 border-b pb-5 last:border-0"><div className="flex min-h-7 items-center justify-between gap-2"><h2 className="font-medium">{t}</h2>{accion}</div>{children}</section>
);

/** Quién es, qué quiere y qué sigue, junto a la conversación. */
export function PanelDePersona({ p, alCambiar }: { p: Persona; alCambiar: () => void }) {
  const { edita } = usePermiso();
  const ruta = `/chats/${p.numero_id}/${encodeURIComponent(p.telefono)}`;
  const ia = useEnvio();
  const bloqueo = useEnvio();
  const [preguntando, setPreguntando] = useState(false);
  const [expediente, setExpediente] = useState(false);
  const calificar = () => ia.hacer(async () => { await api(`${ruta}/calificar`, { metodo: "POST" }); alCambiar(); });
  const marcar = (activo: boolean) => bloqueo.hacer(async () => {
    await api(`/seleccion/bloqueo/${encodeURIComponent(p.telefono)}`, { metodo: "PUT", cuerpo: { activo } });
    toast.success(activo ? "Marcado como No contactar" : "Se quitó No contactar");
    alCambiar();
  });
  const c = p.calificacion;
  const r = p.registro;
  return (
    <div className="grid gap-5 text-sm">
      <Parte
        titulo="Interés"
        accion={edita && <Button variant="ghost" size="sm" disabled={ia.ocupado} onClick={() => void calificar()}>{ia.ocupado ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}{ia.ocupado ? "Leyendo…" : c ? "Volver a leer" : "Leer con IA"}</Button>}
      >
        {ia.error && <Aviso tono="error">{ia.error}</Aviso>}
        {c ? (
          <>
            <div><EtiquetaNivel nivel={c.nivel} /></div>
            <p className="leading-relaxed">{c.resumen}</p>
            {c.siguiente && <p className="rounded-lg bg-primary/8 p-2.5 leading-relaxed"><span className="block text-xs font-medium text-primary">Siguiente paso</span>{c.siguiente}</p>}
            {c.equipo && <dl><Dato titulo="Equipo">{c.equipo}</Dato></dl>}
            <p className="text-xs text-muted-foreground tabular-nums">{c.vieja ? "Escribió después de esta lectura." : `Leído el ${fechaHora(c.calificada_en)}`}</p>
          </>
        ) : <p className="text-muted-foreground">La IA lee la conversación y dice qué tan cerca está de comprar y qué conviene hacer.</p>}
      </Parte>
      <Etiquetas p={p} ruta={ruta} alCambiar={alCambiar} />
      <Parte titulo="En Limenka" accion={p.en_limenka && <Button variant="ghost" size="sm" onClick={() => setExpediente(true)}>Ver todo<ChevronRightIcon data-icon="inline-end" /></Button>}>
        {p.en_limenka && r ? (
          <dl className="grid grid-cols-2 gap-3">
            {p.segmento && <Dato titulo="Tipo"><EtiquetaTipo tipo={p.segmento} /></Dato>}
            <Dato titulo="Equipo">{frase(r.categoria)}</Dato>
            <Dato titulo="Fase">{frase(r.fase)}</Dato>
            <Dato titulo="Registro">{r.dia ? diaCalendario(r.dia) : "—"}</Dato>
            <Dato titulo="Ejecutivo">{titulo(r.ejecutivo)}</Dato>
            <Dato titulo="Esfera">{titulo(r.esfera)}</Dato>
            {p.turno && <div className="col-span-2"><Dato titulo="Turno">{p.turno}. {TURNOS[p.turno]}</Dato></div>}
          </dl>
        ) : <p className="text-muted-foreground">Este teléfono no está en los datos descargados.</p>}
        {p.perfil && p.nombre !== p.perfil && <p className="text-xs text-muted-foreground">En WhatsApp: {p.perfil}</p>}
      </Parte>
      {edita && /^\d{10}$/.test(p.telefono) && (
        <div className="grid gap-2">
          {bloqueo.error && <Aviso tono="error">{bloqueo.error}</Aviso>}
          <Button variant={p.baja ? "outline" : "destructive"} className="justify-self-start" disabled={bloqueo.ocupado} onClick={() => setPreguntando(true)}>{p.baja ? <CheckIcon data-icon="inline-start" /> : <BanIcon data-icon="inline-start" />}{p.baja ? "Quitar No contactar" : "Marcar No contactar"}</Button>
        </div>
      )}
      <Confirmar abierto={preguntando} titulo={p.baja ? "¿Quitar No contactar?" : "¿Marcar No contactar?"} accion={p.baja ? "Quitar la marca" : "Marcar"} peligro={!p.baja} alConfirmar={() => void marcar(!p.baja)} alCerrar={() => setPreguntando(false)}>
        {p.baja ? "Podrá volver a entrar a la lista si cumple las demás reglas. Hazlo solo si la persona lo pidió o si fue un error." : "No volverá a entrar en la lista de ningún número. Se puede quitar después en No contactar."}
      </Confirmar>
      <Cajon abierto={expediente} titulo={titulo(p.nombre)} bajada={telefono(p.telefono)} alCerrar={() => setExpediente(false)} sinFlechas><Expediente clave={p.telefono} alCambiar={alCambiar} /></Cajon>
    </div>
  );
}

function Etiquetas({ p, ruta, alCambiar }: { p: Persona; ruta: string; alCambiar: () => void }) {
  const { edita } = usePermiso();
  const { datos, poner } = useLectura<{ etiquetas: Etiqueta[] }>("/etiquetas");
  const [texto, setTexto] = useState("");
  const todas = datos?.etiquetas ?? [];
  const suyas = todas.filter((e) => p.etiquetas.includes(e.id));
  const guardar = (ids: number[]) => api(`${ruta}/etiquetas`, { metodo: "PUT", cuerpo: { ids } }).then(alCambiar, (e: unknown) => toast.error(mensajeDe(e)));
  const alternar = (id: number) => void guardar(p.etiquetas.includes(id) ? p.etiquetas.filter((x) => x !== id) : [...p.etiquetas, id]);
  const crear = async () => {
    try {
      const r = await api<{ id: number; etiquetas: Etiqueta[] }>("/etiquetas", { metodo: "POST", cuerpo: { nombre: texto.trim(), tono: todas.length % 8 } });
      poner(r);
      setTexto("");
      await guardar([...p.etiquetas, r.id]);
    } catch (e) {
      toast.error(mensajeDe(e));
    }
  };
  const nueva = texto.trim() && !todas.some((e) => sinAcentos(e.nombre) === sinAcentos(texto.trim()));
  return (
    <Parte
      titulo="Etiquetas"
      accion={edita && (
        <Popover onOpenChange={() => setTexto("")}>
          <PopoverTrigger render={<Button variant="ghost" size="sm" />}><PlusIcon data-icon="inline-start" />Etiquetar</PopoverTrigger>
          <PopoverContent align="end" className="w-64 p-0">
            <Command filter={(v, b, claves) => (v === "·nueva" || sinAcentos(claves?.[0] ?? v).includes(sinAcentos(b)) ? 1 : 0)}>
              <CommandInput placeholder="Buscar o crear" value={texto} onValueChange={setTexto} maxLength={30} />
              <CommandList>
                <CommandEmpty>Escribe el nombre para crear la primera.</CommandEmpty>
                <CommandGroup>
                  {todas.map((e) => <CommandItem key={e.id} value={String(e.id)} keywords={[e.nombre]} data-checked={p.etiquetas.includes(e.id)} onSelect={() => alternar(e.id)}><Marca e={e} /></CommandItem>)}
                  {nueva && <CommandItem value="·nueva" onSelect={() => void crear()}><PlusIcon />Crear «{texto.trim()}»</CommandItem>}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      )}
    >
      {suyas.length ? <div className="flex flex-wrap gap-1.5">{suyas.map((e) => <Marca key={e.id} e={e} />)}</div> : <p className="text-muted-foreground">Sin etiquetas.</p>}
    </Parte>
  );
}
