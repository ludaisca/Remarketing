import {
  ArrowDownIcon, ArrowLeftIcon, BanIcon, CheckCheckIcon, CheckIcon, CircleAlertIcon, ClockIcon, DownloadIcon, FileTextIcon, MailIcon, MapPinIcon, PanelRightIcon, PaperclipIcon, SendHorizontalIcon, SparklesIcon, XIcon,
} from "lucide-react";
import { cn } from "cn";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useIsMobile } from "@/hooks/use-mobile";
import { api, subir } from "../api";
import { mensajeDe, useEnvio, useEstado, useLectura, usePermiso } from "../estado";
import { cualDia, diaDe, hora, telefono, titulo } from "../formato";
import { achicar } from "../mensajes/comun";
import { conFormato } from "../mensajes/VistaWhatsApp";
import { Aviso, Cajon } from "../piezas";
import { Enlace, ir } from "../ruta";
import { contenido, ENTREGA } from "../whatsapp/comun";
import { Avatar, EtiquetaNivel, type Mensaje, type Persona, vence } from "./comun";
import { PanelDePersona } from "./PanelDePersona";

interface Hilo { persona: Persona; mensajes: Mensaje[]; hay_mas: boolean }

/** `cual` es "número/teléfono". */
export function Conversacion({ cual }: { cual: string }) {
  const enTelefono = useIsMobile();
  const { edita } = usePermiso();
  const { pulso, refrescarPulso } = useEstado();
  const [cuantos, setCuantos] = useState(60);
  const { datos, error, releer } = useLectura<Hilo>(`/chats/${cual}?cuantos=${cuantos}&sello=${pulso?.sello ?? ""}`);
  // De entrada se muestra solo si la conversación queda cómoda a lo ancho.
  const [panel, setPanel] = useState(() => !enTelefono && innerWidth / Number.parseFloat(getComputedStyle(document.documentElement).fontSize) >= 88);
  const p = datos?.persona;

  // Abrirla la marca como leída, mientras la pestaña esté a la vista.
  const sinLeer = p?.sin_leer ?? 0;
  useEffect(() => {
    if (!sinLeer || !edita || document.hidden) return;
    void api(`/chats/${cual}/leido`, { metodo: "PUT", cuerpo: { leido: true } }).then(refrescarPulso, () => {});
  }, [sinLeer, edita, cual, refrescarPulso]);

  const alto = useAltoVisible(enTelefono);
  const nombre = p?.nombre ? titulo(p.nombre) : telefono(p?.telefono ?? cual.split("/")[1]!);
  const volver = `/chats${location.search}`;
  // Se sale de la conversación: si siguiera abierta, se volvería a marcar como leída.
  const marcarSinLeer = () => void api(`/chats/${cual}/leido`, { metodo: "PUT", cuerpo: { leido: false } }).then(() => { ir(volver); void refrescarPulso(); }, (e: unknown) => toast.error(mensajeDe(e)));
  const ficha = p && <PanelDePersona p={p} alCambiar={() => { releer(); void refrescarPulso(); }} />;
  return (
    <div className="flex h-full min-h-0" style={enTelefono ? { height: alto } : undefined}>
      <section aria-label={`Conversación con ${nombre}`} className="@container flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center gap-2 border-b bg-background px-3 pt-[env(safe-area-inset-top)]">
          <div className="flex h-15 min-w-0 flex-1 items-center gap-2.5">
            <Enlace a={volver} aria-label="Volver a Chats" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-ml-2 lg:hidden")}><ArrowLeftIcon /></Enlace>
            <button type="button" className="flex min-w-0 items-center gap-2.5 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-expanded={panel} onClick={() => setPanel(!panel)}>
              <Avatar nombre={p?.nombre ? nombre : null} telefono={cual.split("/")[1]!} className="size-9" />
              <span className="min-w-0 leading-tight"><span className="flex items-center gap-2"><span className="truncate font-medium">{nombre}</span>{p?.calificacion && <span className="@max-md:hidden"><EtiquetaNivel nivel={p.calificacion.nivel} /></span>}</span><span className="block truncate text-xs text-muted-foreground tabular-nums">{p && `${telefono(p.telefono)} · ${p.numero}`}</span></span>
            </button>
          </div>
          {edita && p?.entro_en && <Button variant="ghost" size="icon" aria-label="Marcar como no leído" title="Marcar como no leído" onClick={marcarSinLeer}><MailIcon /></Button>}
          <Button variant="ghost" size="icon" aria-label="Datos de la persona" title="Datos de la persona" aria-pressed={panel} className="aria-pressed:bg-muted" onClick={() => setPanel(!panel)}><PanelRightIcon /></Button>
        </header>
        {error && <div className="p-3"><Aviso tono="error">{error}</Aviso></div>}
        {datos ? <Mensajes cual={cual} d={datos} alPedirMas={() => setCuantos((n) => n + 100)} alCambiar={releer} /> : !error && <div className="fondo-chat grid flex-1 content-end gap-3 p-4" role="status" aria-label="Cargando"><Skeleton className="h-12 w-56 rounded-2xl" /><Skeleton className="h-16 w-64 justify-self-end rounded-2xl" /><Skeleton className="h-10 w-40 rounded-2xl" /></div>}
        {p && <Redactor cual={cual} p={p} alMandar={() => { releer(); void refrescarPulso(); }} />}
      </section>
      {enTelefono
        ? <Cajon abierto={panel} titulo={nombre} bajada={p && telefono(p.telefono)} alCerrar={() => setPanel(false)} sinFlechas>{ficha}</Cajon>
        : panel && p && <aside aria-label="Datos de la persona" className="w-80 shrink-0 overflow-y-auto border-l bg-background p-4">{ficha}</aside>}
    </div>
  );
}

/** En el teléfono, lo que queda a la vista cuando sale el teclado. */
function useAltoVisible(usar: boolean): number | undefined {
  const [alto, setAlto] = useState(() => visualViewport?.height);
  useEffect(() => {
    const v = visualViewport;
    if (!usar || !v) return;
    const medir = () => {
      setAlto(v.height);
      scrollTo(0, 0);
    };
    medir();
    v.addEventListener("resize", medir);
    return () => v.removeEventListener("resize", medir);
  }, [usar]);
  return alto;
}

function Mensajes({ cual, d, alPedirMas, alCambiar }: { cual: string; d: Hilo; alPedirMas: () => void; alCambiar: () => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const abajo = useRef(true);
  const antes = useRef<{ primero: string | undefined; ultimo: string | undefined; alto: number }>({ primero: undefined, ultimo: undefined, alto: 0 });
  const [hayNuevos, setHayNuevos] = useState(false);
  const primero = d.mensajes[0]?.id;
  const ultimo = d.mensajes.at(-1);

  // Lo nuevo baja la vista solo si ya se estaba abajo; lo anterior no la mueve.
  useLayoutEffect(() => {
    const c = caja.current!;
    const a = antes.current;
    if (a.ultimo !== ultimo?.id) {
      if (abajo.current || !ultimo?.entra) c.scrollTop = c.scrollHeight;
      else setHayNuevos(true);
    } else if (a.primero !== primero && a.alto) c.scrollTop += c.scrollHeight - a.alto;
    antes.current = { primero, ultimo: ultimo?.id, alto: c.scrollHeight };
  }, [primero, ultimo]);
  // Las fotos crecen al cargar y el teclado achica la caja: si se estaba abajo, se sigue abajo.
  useEffect(() => {
    const c = caja.current!;
    const o = new ResizeObserver(() => { if (abajo.current) c.scrollTop = c.scrollHeight; });
    o.observe(c);
    o.observe(c.firstElementChild!);
    return () => o.disconnect();
  }, []);

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={caja} tabIndex={0} role="log" aria-label="Mensajes" className="fondo-chat h-full overflow-y-auto overscroll-contain outline-none"
        onScroll={(e) => {
          const c = e.currentTarget;
          abajo.current = c.scrollHeight - c.scrollTop - c.clientHeight < 80;
          if (abajo.current) setHayNuevos(false);
        }}
      >
        <ol className="mx-auto flex min-h-full max-w-3xl flex-col justify-end px-3 py-4 md:px-5">
          {d.hay_mas && <li className="mb-3 self-center"><Button variant="secondary" size="sm" onClick={alPedirMas}>Ver anteriores</Button></li>}
          {d.mensajes.map((m, i) => {
            const previo = d.mensajes[i - 1];
            const otroDia = !previo || diaDe(previo.fecha) !== diaDe(m.fecha);
            return (
              <Fragment key={m.id}>
                {otroDia && <li className="my-3 self-center rounded-full bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs">{cualDia(m.fecha)}</li>}
                <Burbuja cual={cual} m={m} junta={!otroDia && previo.entra === m.entra} alCambiar={alCambiar} />
              </Fragment>
            );
          })}
        </ol>
      </div>
      {hayNuevos && <Button size="sm" className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full shadow-md" onClick={() => caja.current?.scrollTo({ top: caja.current.scrollHeight, behavior: "smooth" })}><ArrowDownIcon data-icon="inline-start" />Mensajes nuevos</Button>}
    </div>
  );
}

export function Palomitas({ estado }: { estado: string | null }) {
  if (!estado) return null;
  const nombre = ENTREGA[estado]?.[0] ?? estado;
  if (estado === "fallido") return <CircleAlertIcon aria-label={nombre} className="size-3.5 shrink-0 text-destructive" />;
  const Icono = estado === "aceptado" ? ClockIcon : estado === "enviado" ? CheckIcon : CheckCheckIcon;
  return <Icono aria-label={nombre} className={cn("size-3.5 shrink-0", estado === "leido" ? "text-primary" : "text-muted-foreground")} />;
}

const conEnlaces = (t: string) => t.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/).map((x, i) => (i % 2 ? <a key={i} href={x} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline underline-offset-2">{x}</a> : <Fragment key={i}>{conFormato(x)}</Fragment>));
const tamano = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

function Burbuja({ cual, m, junta, alCambiar }: { cual: string; m: Mensaje; junta: boolean; alCambiar: () => void }) {
  const esArchivo = ["image", "video", "audio", "document", "sticker"].includes(m.tipo);
  const texto = m.tipo === "location" ? null : esArchivo || m.texto ? m.texto : contenido(m);
  return (
    <li className={cn("group/burbuja relative flex max-w-[86%] flex-col md:max-w-[75%]", m.entra ? "items-start self-start" : "items-end self-end", junta ? "mt-1" : "mt-3", m.reaccion && "mb-3")}>
      <div className={cn("relative grid gap-1.5 rounded-2xl px-3 py-2 text-sm shadow-xs", m.entra ? "rounded-tl-md bg-card" : "rounded-tr-md bg-[color-mix(in_oklab,var(--primary)_16%,var(--card))]")}>
        {m.cita && <span className="block border-l-3 border-primary/60 bg-foreground/5 px-2 py-1 text-xs text-muted-foreground"><span className="block font-medium text-foreground">{m.cita.entra ? "Su mensaje" : "Tu mensaje"}</span><span className="line-clamp-2">{contenido(m.cita)}</span></span>}
        {esArchivo && <Archivo cual={cual} m={m} alCambiar={alCambiar} />}
        {m.tipo === "template" && m.adjunto && <Archivo cual={cual} m={{ ...m, tipo: "image" }} alCambiar={alCambiar} />}
        {m.tipo === "location" && <Lugar texto={m.texto ?? ""} />}
        {texto && <p className="leading-relaxed wrap-anywhere whitespace-pre-wrap">{conEnlaces(texto)}</p>}
        <span className="flex items-center justify-end gap-1.5 text-[0.6875rem] text-muted-foreground tabular-nums">
          {m.baja && <span className="font-medium text-destructive">Pidió la baja</span>}
          {m.prueba && <span>Prueba</span>}
          {m.tipo === "template" && !m.prueba && <span>Campaña</span>}
          {m.autor && m.autor !== "Campaña" && <span className="max-w-32 truncate">{m.autor}</span>}
          <time dateTime={m.fecha}>{hora(m.fecha)}</time>{!m.entra && <Palomitas estado={m.estado} />}
        </span>
        {m.reaccion && <span aria-label={`Reaccionó con ${m.reaccion}`} className={cn("absolute -bottom-3.5 rounded-full border bg-card px-1.5 py-0.5 text-sm leading-none shadow-xs", m.entra ? "left-2" : "right-2")}>{m.reaccion}</span>}
      </div>
      {m.error && <span className="mt-1 px-1 text-xs text-destructive">{m.error}</span>}
    </li>
  );
}

function Lugar({ texto }: { texto: string }) {
  const lineas = texto.split("\n");
  const punto = lineas.at(-1)!;
  return <a href={`https://www.google.com/maps?q=${encodeURIComponent(punto)}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 underline-offset-2 hover:underline"><MapPinIcon className="size-5 shrink-0 text-primary" /><span>{lineas.slice(0, -1).join(", ") || "Ver ubicación en el mapa"}</span></a>;
}

function Archivo({ cual, m, alCambiar }: { cual: string; m: Mensaje; alCambiar: () => void }) {
  const { edita } = usePermiso();
  const [grande, setGrande] = useState(false);
  const { ocupado, error, hacer } = useEnvio();
  if (!m.adjunto) return <span className="flex items-center gap-2 text-muted-foreground italic">{m.falta_archivo && !m.sin_archivo ? <><Spinner className="size-3.5" />Bajando el archivo…</> : `${contenido({ tipo: m.tipo, texto: null })}: el archivo ya no está en WhatsApp`}</span>;
  const url = `/api/chats/adjuntos/${m.adjunto}`;
  const nombre = m.archivo ?? "Documento";
  if (m.tipo === "sticker") return <img src={url} alt="Sticker" loading="lazy" className="size-32 object-contain" />;
  if (m.tipo === "image") {
    return (
      <>
        <button type="button" onClick={() => setGrande(true)} className="-mx-1.5 -mt-0.5 overflow-hidden rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"><img src={url} alt={m.entra ? "Foto que mandó" : "Foto enviada"} loading="lazy" className="max-h-72 min-h-20 w-full min-w-40 object-cover" /></button>
        <Dialog open={grande} onOpenChange={setGrande}>
          <DialogContent className="md:max-w-4xl">
            <DialogHeader><DialogTitle>{m.entra ? "Foto que mandó" : "Foto enviada"}</DialogTitle><DialogDescription>{cualDia(m.fecha)}, {hora(m.fecha)}</DialogDescription></DialogHeader>
            <img src={url} alt="" className="mx-auto max-h-[75dvh] rounded-lg object-contain" />
            <a href={`${url}?bajar=si`} download className={cn(buttonVariants({ variant: "outline" }), "justify-self-start")}><DownloadIcon data-icon="inline-start" />Descargar</a>
          </DialogContent>
        </Dialog>
      </>
    );
  }
  if (m.tipo === "video") return <video src={url} controls preload="metadata" className="-mx-1.5 max-h-72 rounded-xl" />;
  if (m.tipo === "audio") {
    return (
      <div className="grid gap-1.5">
        <audio src={url} controls preload="metadata" className="h-10 w-60 max-w-full" />
        {m.transcripcion ? <p className="leading-relaxed wrap-anywhere">“{m.transcripcion}”</p> : edita && m.entra && (
          <button
            type="button" disabled={ocupado} className="flex items-center gap-1.5 justify-self-start rounded-sm py-1 text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            onClick={() => void hacer(async () => { await api(`/chats/${cual}/transcribir`, { metodo: "POST", cuerpo: { mensaje: m.id } }); alCambiar(); })}
          >
            {ocupado ? <Spinner className="size-3.5" /> : <SparklesIcon className="size-3.5" />}{ocupado ? "Escuchando…" : "Pasar a texto"}
          </button>
        )}
        {error && <span className="text-xs text-destructive">{error}</span>}
      </div>
    );
  }
  return (
    <a href={`${url}?bajar=si`} download className="flex items-center gap-3 rounded-lg bg-foreground/5 p-2.5 outline-none hover:bg-foreground/8 focus-visible:ring-3 focus-visible:ring-ring/50">
      <FileTextIcon aria-hidden className="size-7 shrink-0 text-primary" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{nombre}</span><span className="text-xs text-muted-foreground tabular-nums">{m.peso ? tamano(m.peso) : ""}</span></span><DownloadIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </a>
  );
}

function Redactor({ cual, p, alMandar }: { cual: string; p: Persona; alMandar: () => void }) {
  const { edita } = usePermiso();
  const enTelefono = useIsMobile();
  const guardado = `borrador:${cual}`;
  const [texto, setTexto] = useState(() => sessionStorage.getItem(guardado) ?? "");
  const [archivo, setArchivo] = useState<File>();
  const [avisos, setAvisos] = useState<string[]>([]);
  const envio = useEnvio();
  const idea = useEnvio();
  const campo = useRef<HTMLTextAreaElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const [, otraVez] = useState(0);
  const limite = vence(p.entro_en);
  useEffect(() => void sessionStorage.setItem(guardado, texto), [guardado, texto]);
  // Para que la cuenta de las 24 horas avance sola.
  useEffect(() => {
    const reloj = setInterval(() => otraVez((n) => n + 1), 30_000);
    return () => clearInterval(reloj);
  }, []);

  const nota = (t: string) => <p className="border-t bg-background px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-center text-sm text-muted-foreground">{t}</p>;
  if (!edita) return nota("Tu usuario puede leer las conversaciones, pero no contestar.");
  if (!p.activo) return nota("Este número ya no está conectado, así que no se puede contestar desde él.");
  if (!p.entro_en) return nota("Todavía no contesta. Cuando escriba, se le podrá responder aquí durante 24 horas.");
  if (!limite) return nota("Pasaron más de 24 horas desde su último mensaje y WhatsApp ya no deja contestarle. Si vuelve a escribir, se abre otra vez.");

  // Por Colibly solo se puede mandar texto.
  const conArchivos = p.via === "meta";
  const mandar = async () => {
    if ((!texto.trim() && !archivo) || envio.ocupado) return;
    const bien = await envio.hacer(async () => {
      let adjunto: string | null = null;
      if (archivo) {
        const esFoto = archivo.type.startsWith("image/");
        const listo = esFoto ? await achicar(archivo, 2000) : archivo;
        adjunto = (await subir<{ id: string }>(`/chats/adjuntos?nombre=${encodeURIComponent(archivo.name)}`, listo, "application/octet-stream")).id;
      }
      await api(`/chats/${cual}/mensajes`, { metodo: "POST", cuerpo: { texto, adjunto } });
    });
    if (!bien) return;
    // Si ya se cambió de conversación, esto es lo único que quita el borrador.
    if (sessionStorage.getItem(guardado) === texto) sessionStorage.removeItem(guardado);
    setTexto("");
    setArchivo(undefined);
    setAvisos([]);
    alMandar();
    campo.current?.focus();
  };
  const sugerir = () => idea.hacer(async () => {
    const r = await api<{ texto: string; avisos: string[] }>(`/chats/${cual}/sugerir`, { metodo: "POST" });
    setTexto(r.texto);
    setAvisos(r.avisos);
    campo.current?.focus();
  });
  const minutos = Math.round((limite.getTime() - Date.now()) / 60_000);
  const poco = minutos < 180;
  return (
    <form className="grid shrink-0 gap-2 border-t bg-background px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); void mandar(); }}>
      {p.baja && <p className="flex items-start gap-2 text-sm text-destructive"><BanIcon aria-hidden className="mt-0.5 size-4 shrink-0" />Pidió que no le escriban. Contesta solo lo que preguntó.</p>}
      {(envio.error || idea.error) && <Aviso tono="error">{envio.error || idea.error}</Aviso>}
      {avisos.map((a) => <Aviso key={a} tono="ojo">{a}</Aviso>)}
      {archivo && <div className="flex items-center gap-2 justify-self-start rounded-lg bg-muted py-1 pr-1 pl-3 text-sm"><PaperclipIcon aria-hidden className="size-4 text-muted-foreground" /><span className="max-w-56 truncate">{archivo.name || "Foto pegada"}</span><Button type="button" variant="ghost" size="icon-xs" aria-label="Quitar el archivo" onClick={() => setArchivo(undefined)}><XIcon /></Button></div>}
      <div className="flex items-end gap-1.5">
        {conArchivos && <Button type="button" variant="ghost" size="icon" aria-label="Adjuntar foto, video o PDF" title="Adjuntar foto, video o PDF" onClick={() => entrada.current?.click()}><PaperclipIcon /></Button>}
        <input ref={entrada} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,application/pdf" className="hidden" tabIndex={-1} aria-hidden onChange={(e) => { setArchivo(e.target.files?.[0]); e.target.value = ""; }} />
        <Textarea
          ref={campo} value={texto} rows={1} maxLength={4096} aria-label="Mensaje" placeholder={idea.ocupado ? "Escribiendo una propuesta…" : "Escribe un mensaje"} disabled={idea.ocupado} readOnly={envio.ocupado} enterKeyHint={enTelefono ? "enter" : "send"}
          className="max-h-40 min-h-(--alto) flex-1 resize-none overflow-y-auto rounded-2xl py-[calc((var(--alto)-1.5rem)/2)] leading-normal md:text-sm"
          onChange={(e) => setTexto(e.target.value)}
          onPaste={(e) => {
            const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
            if (f && conArchivos) { e.preventDefault(); setArchivo(f); }
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || enTelefono || e.nativeEvent.isComposing) return;
            e.preventDefault();
            void mandar();
          }}
        />
        {!texto.trim() && !archivo && <Button type="button" variant="outline" aria-label="Proponer una respuesta con IA" title="La IA propone una respuesta. No se manda hasta que tú la envíes." disabled={idea.ocupado} onClick={() => void sugerir()}>{idea.ocupado ? <Spinner /> : <SparklesIcon />}<span className="@max-lg:hidden">Proponer</span></Button>}
        <Button type="submit" size="icon" aria-label="Enviar" title="Enviar" disabled={envio.ocupado || (!texto.trim() && !archivo)}>{envio.ocupado ? <Spinner /> : <SendHorizontalIcon />}</Button>
      </div>
      <p className={cn("px-1 text-xs tabular-nums", poco ? "font-medium text-warning" : "text-muted-foreground max-md:hidden")}>
        {poco ? `Quedan ${minutos >= 60 ? `${Math.floor(minutos / 60)} h ${minutos % 60} min` : `${Math.max(1, minutos)} min`} para contestarle` : `Puedes contestarle hasta ${cualDia(limite.toISOString()) === "Hoy" ? "hoy" : "mañana"} a las ${hora(limite.toISOString())}. Mayús+Enter: otro renglón.`}
      </p>
    </form>
  );
}
