import { BookOpenIcon, KeyRoundIcon, PencilIcon, PlusIcon, RefreshCwIcon, SendIcon, SmartphoneIcon, UnplugIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api, type Tipo } from "../api";
import { useEnvio, useLectura, usePermiso } from "../estado";
import { fecha, fechaHora, numero as conComas, telefono, titulo } from "../formato";
import { Aviso, Confirmar, Copiar, Dato, Estado, Pagina, useUltimo, Vacio, Ventana } from "../piezas";
import { TIPOS } from "../reglas-texto";
import { Enlace, useRuta } from "../ruta";
import { type App, CALIDAD, type Colibly, conEspacios, type Conectado, contenido, ENTREGA, ESTADO, limite, NOMBRE, nombreDe, type Numero } from "./comun";
import { Guia } from "./Guia";

type Abierto = { que: "colibly" | "canales" } | { que: "app"; app?: App } | { que: "agregar"; app: App } | { que: "editar" | "probar" | "activar"; numero: Numero };

export function Numeros() {
  const { camino } = useRuta();
  return camino === "/numeros/guia" ? <Guia /> : <Lista />;
}

function Lista() {
  const { admin } = usePermiso();
  const { datos, error, poner, releer } = useLectura<Conectado>("/numeros");
  const [abierto, setAbierto] = useState<Abierto>();
  const visto = useUltimo(abierto);
  const cerrar = () => setAbierto(undefined);
  const guia = <Enlace a="/numeros/guia" className={buttonVariants({ variant: "outline" })}><BookOpenIcon data-icon="inline-start" />Guía paso a paso</Enlace>;

  // Mientras falta que Meta compruebe la dirección, se mira seguido.
  const espera = datos?.apps.some((a) => !a.verificada_en) ?? false;
  useEffect(() => {
    if (!espera) return;
    const reloj = setInterval(() => !document.hidden && releer(), 5000);
    return () => clearInterval(reloj);
  }, [espera, releer]);

  if (!datos) return <Pagina titulo="Números">{error ? <Aviso tono="error">{error}</Aviso> : <div className="grid gap-4" role="status" aria-label="Cargando"><Skeleton className="h-40 rounded-xl" /><Skeleton className="h-40 rounded-xl" /></div>}</Pagina>;
  const { apps, numeros, colibly } = datos;
  const hay = apps.length > 0 || colibly !== null;
  return (
    <Pagina titulo="Números" acciones={apps.length > 0 && guia}>
      {error && <Aviso tono="error">{error}</Aviso>}
      {!hay && (
        <>
          <p className="max-w-3xl text-sm text-muted-foreground">Hay dos caminos y se pueden usar los dos a la vez, con números distintos. En ambos, conectar un número no lo quita de donde ya lo usas.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle><h2>Directo con Meta</h2></CardTitle><CardDescription>Para números nuevos o de WAB. Permite escribir los mensajes aquí, mandarlos con imagen y contestar con fotos y PDF.</CardDescription></CardHeader>
              <CardContent className="text-sm text-muted-foreground">La primera vez son unos 20 minutos en la página de Meta. La guía lleva de la mano.</CardContent>
              <CardFooter className="mt-auto flex-wrap gap-2">{admin && <Button onClick={() => setAbierto({ que: "app" })}>Conectar con Meta</Button>}{guia}</CardFooter>
            </Card>
            <Card>
              <CardHeader><CardTitle><h2>Por Colibly</h2></CardTitle><CardDescription>Para números que ya están en Colibly. Usa las plantillas que Meta ya les aprobó ahí, sin imagen.</CardDescription></CardHeader>
              <CardContent className="text-sm text-muted-foreground">Solo hace falta pegar una llave. Por este camino no se pueden mandar imágenes ni archivos.</CardContent>
              <CardFooter className="mt-auto">{admin && <Button onClick={() => setAbierto({ que: "colibly" })}>Conectar con Colibly</Button>}</CardFooter>
            </Card>
          </div>
        </>
      )}
      {hay && (
        <section className="grid gap-3">
          <h2 className="font-medium">Números conectados</h2>
          {!numeros.length && <Vacio icono={<SmartphoneIcon />} titulo="Ninguno todavía">Empieza con uno de poco movimiento y pruébalo antes de conectar los demás. Se agregan abajo.</Vacio>}
          <div className="grid gap-4 lg:grid-cols-2">{numeros.map((n) => <Tarjeta key={n.id} n={n} otras={numeros.some((x) => x.esferas.length > 0)} abrir={setAbierto} alCambiar={poner} />)}</div>
          {numeros.some((n) => n.via === "meta") && <p className="text-sm text-muted-foreground">El límite de Meta es de todo el portafolio: lo comparten todos los números, también los que siguen en WAB.</p>}
        </section>
      )}
      {hay && (
        <section className="grid gap-3">
          <h2 className="font-medium">Conexiones</h2>
          {apps.map((a) => <TarjetaApp key={a.id} a={a} usada={numeros.some((n) => n.app === a.id)} abrir={setAbierto} alCambiar={poner} />)}
          {colibly && <TarjetaColibly c={colibly} usada={numeros.some((n) => n.via === "colibly")} abrir={setAbierto} alCambiar={poner} />}
          {admin && <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setAbierto({ que: "app" })}>{apps.length ? "Conectar otra App de Meta" : "Conectar con Meta"}</Button>{!colibly && <Button variant="outline" onClick={() => setAbierto({ que: "colibly" })}>Conectar con Colibly</Button>}</div>}
        </section>
      )}
      {visto?.que === "colibly" && <FormaColibly key={`colibly${abierto ? "a" : "c"}`} abierta={abierto !== undefined} cambia={colibly !== null} alGuardar={poner} alCerrar={cerrar} alSeguir={() => setAbierto({ que: "canales" })} />}
      {visto?.que === "canales" && <Canales abierta={abierto !== undefined} alGuardar={poner} alCerrar={cerrar} />}
      {visto?.que === "app" && <FormaApp key={`app${visto.app?.id ?? ""}${abierto ? "a" : "c"}`} abierta={abierto !== undefined} a={visto.app} alGuardar={poner} alCerrar={cerrar} />}
      {visto?.que === "agregar" && <Agregar abierta={abierto !== undefined} a={visto.app} alGuardar={poner} alCerrar={cerrar} />}
      {visto?.que === "editar" && <Editar key={visto.numero.id} abierta={abierto !== undefined} n={visto.numero} alGuardar={poner} alCerrar={cerrar} />}
      {visto?.que === "activar" && <Activar abierta={abierto !== undefined} n={visto.numero} alGuardar={poner} alCerrar={cerrar} />}
      {visto?.que === "probar" && abierto && <Probar n={visto.numero} alCerrar={cerrar} />}
    </Pagina>
  );
}

function Tarjeta({ n, otras, abrir, alCambiar }: { n: Numero; otras: boolean; abrir: (a: Abierto) => void; alCambiar: (d: Conectado) => void }) {
  const { admin } = usePermiso();
  const { ocupado, error, hacer } = useEnvio();
  const [preguntando, setPreguntando] = useState(false);
  const estado = ESTADO[n.estado ?? ""] ?? [n.estado ?? "Sin leer", "nada"];
  const calidad = CALIDAD[n.calidad ?? ""] ?? ["Calidad sin medir", "nada"];
  const aviso = n.problema ?? NOMBRE[n.estado_nombre ?? ""];
  return (
    <Card>
      <CardHeader>
        <CardTitle><h3>{nombreDe(n)}</h3></CardTitle>
        <CardDescription className="tabular-nums">{conEspacios(n.telefono)}{n.via === "colibly" ? " · por Colibly" : n.waba && ` · ${n.waba}`}</CardDescription>
        {admin && <CardAction><Button variant="ghost" size="icon-sm" aria-label={`Editar ${nombreDe(n)}`} title="Editar" onClick={() => abrir({ que: "editar", numero: n })}><PencilIcon /></Button></CardAction>}
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex flex-wrap gap-1.5"><Estado tono={estado[1]}>{estado[0]}</Estado><Estado tono={calidad[1]}>{calidad[0]}</Estado></div>
        <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums">
          <Dato titulo="Manda al día">{n.segmentos.length ? `Hasta ${conComas(n.por_dia)}` : "Nada todavía"}</Dato>
          {n.via === "meta" && <Dato titulo="Límite de Meta">{limite(n.limite)}</Dato>}
          <Dato titulo="Le escribe a">{n.segmentos.length ? n.segmentos.map((s) => `${TIPOS[s]}s`).join(", ").replace("Oportunidads", "Oportunidades") : "Sin elegir"}</Dato>
          <Dato titulo="Último mensaje recibido">{fechaHora(n.ultima_respuesta)}</Dato>
          <Dato titulo="De las esferas">{n.esferas.length ? n.esferas.map(titulo).join(", ") : otras ? "Las demás" : "Todas"}</Dato>
          <Dato titulo="Última revisión">{fechaHora(n.revisado_en)}</Dato>
        </dl>
        {aviso && <Aviso tono={n.problema ? "error" : "ojo"}>{aviso}</Aviso>}
        {n.detenido && <Aviso tono="ojo" accion={<Enlace a="/envios/hoy" className={buttonVariants({ variant: "outline", size: "sm" })}>Ir a Envíos</Enlace>}>No está enviando campañas: {n.detenido}</Aviso>}
        {error && <Aviso tono="error">{error}</Aviso>}
      </CardContent>
      {admin && (
        <CardFooter className="mt-auto flex-wrap gap-2">
          {n.via === "meta" && n.estado && n.estado !== "CONNECTED" && n.estado !== "BANNED" && <Button size="sm" onClick={() => abrir({ que: "activar", numero: n })}>Activar</Button>}
          <Button variant="outline" size="sm" onClick={() => abrir({ que: "probar", numero: n })}><SendIcon data-icon="inline-start" />Probar</Button>
          <Button variant="outline" size="sm" disabled={ocupado} onClick={() => void hacer(async () => alCambiar(await api(`/numeros/${n.id}/revisar`, { metodo: "POST" })))}>{ocupado ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}Actualizar</Button>
          <Button variant="ghost" size="sm" className="ml-auto text-muted-foreground" disabled={ocupado} onClick={() => setPreguntando(true)}><UnplugIcon data-icon="inline-start" />Desconectar</Button>
        </CardFooter>
      )}
      <Confirmar
        abierto={preguntando} titulo={`¿Desconectar ${nombreDe(n)}?`} accion="Desconectar" peligro alCerrar={() => setPreguntando(false)}
        alConfirmar={() => void hacer(async () => { alCambiar(await api(`/numeros/${n.id}`, { metodo: "DELETE" })); toast.success("Número desconectado"); })}
      >
        Aquí dejan de llegar sus mensajes y de detectarse sus bajas, y ya no manda campañas. {n.via === "meta" ? "En Meta el número sigue igual, WAB no se afecta" : "En Colibly el número sigue igual"} y lo que ya llegó se conserva.
      </Confirmar>
    </Card>
  );
}

function TarjetaApp({ a, usada, abrir, alCambiar }: { a: App; usada: boolean; abrir: (a: Abierto) => void; alCambiar: (d: Conectado) => void }) {
  const { admin } = usePermiso();
  const { ocupado, error, hacer } = useEnvio();
  const dias = a.vence_en ? Math.floor((Date.parse(a.vence_en) - Date.now()) / 86_400_000) : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle><h3>{a.nombre}</h3></CardTitle>
        <CardDescription className="tabular-nums">App {a.app_id}</CardDescription>
        {admin && <CardAction><Button variant="outline" size="sm" onClick={() => abrir({ que: "app", app: a })}><KeyRoundIcon data-icon="inline-start" />Cambiar claves</Button></CardAction>}
      </CardHeader>
      <CardContent className="grid gap-4">
        {a.problema && <Aviso tono="error">{a.problema} Mientras tanto no se puede leer ni enviar nada.</Aviso>}
        {error && <Aviso tono="error">{error}</Aviso>}
        {dias !== null && dias < 30 && <Aviso tono="ojo">{dias < 0 ? "El token venció" : "El token vence"} el {fecha(a.vence_en)}. Genera uno que no caduque.</Aviso>}
        <div className="flex flex-wrap gap-1.5">
          <Estado tono={a.verificada_en ? "bien" : "ojo"}>{a.verificada_en ? "Meta ya conoce la dirección" : "Falta poner la dirección en Meta"}</Estado>
          <Estado tono={a.ultimo_aviso_en ? "bien" : "nada"}>{a.ultimo_aviso_en ? `Último aviso de Meta: ${fechaHora(a.ultimo_aviso_en)}` : "Meta todavía no manda avisos"}</Estado>
          {!a.vence_en && <Estado tono="bien">El token no caduca</Estado>}
        </div>
        {a.ruta && a.verificacion && (
          <FieldGroup className="sm:grid sm:grid-cols-2">
            <Field><FieldLabel htmlFor={`url${a.id}`}>Dirección (Callback URL)</FieldLabel><Copiar id={`url${a.id}`} valor={`${location.origin}/avisos/meta/${a.ruta}`} /></Field>
            <Field><FieldLabel htmlFor={`palabra${a.id}`}>Palabra clave (Verify token)</FieldLabel><Copiar id={`palabra${a.id}`} valor={a.verificacion} /></Field>
          </FieldGroup>
        )}
      </CardContent>
      {admin && (
        <CardFooter className="flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => abrir({ que: "agregar", app: a })}><PlusIcon data-icon="inline-start" />Agregar números</Button>
          {!usada && <Button variant="ghost" size="sm" className="ml-auto text-muted-foreground" disabled={ocupado} onClick={() => void hacer(async () => alCambiar(await api(`/numeros/apps/${a.id}`, { metodo: "DELETE" })))}>Quitar esta App</Button>}
        </CardFooter>
      )}
    </Card>
  );
}

function FormaApp({ abierta, a, alGuardar, alCerrar }: { abierta: boolean; a: App | undefined; alGuardar: (d: Conectado) => void; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const guardar = async (d: FormData) => {
    if (!(await hacer(async () => alGuardar(await api("/numeros/apps", { metodo: "PUT", cuerpo: { appId: a?.app_id ?? d.get("appId"), secreto: d.get("secreto"), token: d.get("token") } }))))) return;
    toast.success(a ? "Claves cambiadas" : "Conectado con Meta");
    alCerrar();
  };
  return (
    <Ventana
      abierta={abierta} titulo={a ? `Cambiar las claves de ${a.nombre}` : "Conectar con Meta"} accion={ocupado ? "Comprobando con Meta…" : "Comprobar y guardar"} ocupado={ocupado} error={error}
      bajada="Se comprueban con Meta, se guardan cifradas y no se vuelven a mostrar. Los pasos 1 a 3 de la guía dicen de dónde sale cada una." alGuardar={(d) => void guardar(d)} alCerrar={alCerrar}
    >
      <FieldGroup>
        {!a && <Field><FieldLabel htmlFor="appId">Identificador de la App (App ID)</FieldLabel><Input id="appId" name="appId" inputMode="numeric" required autoComplete="off" /></Field>}
        <Field><FieldLabel htmlFor="secreto">Clave secreta de la App (App Secret)</FieldLabel><Input id="secreto" name="secreto" type="password" required autoComplete="off" /></Field>
        <Field><FieldLabel htmlFor="token-meta">Token del usuario del sistema</FieldLabel><Input id="token-meta" name="token" type="password" required autoComplete="off" /></Field>
      </FieldGroup>
    </Ventana>
  );
}

interface Cuenta { id: string; nombre: string | null; otrasApps: string[]; numeros: { id: string; telefono: string; nombre: string | null; calidad: string | null; estado: string | null; conectado: boolean }[] }
interface Disponibles { cuentas: Cuenta[]; fallas: { waba: string; error: string }[] }

function Agregar({ abierta, a, alGuardar, alCerrar }: { abierta: boolean; a: App; alGuardar: (d: Conectado) => void; alCerrar: () => void }) {
  const [d, setD] = useState<Disponibles>();
  const buscar = useEnvio();
  const conectar = useEnvio();
  const [cual, setCual] = useState("");
  const leer = (waba?: string) => buscar.hacer(async () => {
    const r = await api<Disponibles>(`/numeros/apps/${a.id}/disponibles${waba ? `?waba=${encodeURIComponent(waba)}` : ""}`);
    setD((antes) => (waba && antes ? { ...antes, cuentas: [...r.cuentas, ...antes.cuentas.filter((c) => c.id !== waba)] } : r));
  });
  useEffect(() => {
    if (abierta) void leer();
  }, [abierta, a.id]);

  const unir = async (waba: string, id: string) => {
    setCual(id);
    await conectar.hacer(async () => {
      alGuardar(await api("/numeros", { metodo: "POST", cuerpo: { app: a.id, waba, id } }));
      setD((x) => x && { ...x, cuentas: x.cuentas.map((c) => ({ ...c, numeros: c.numeros.map((n) => (n.id === id ? { ...n, conectado: true } : n)) })) });
      toast.success("Número conectado. Pruébalo antes de seguir con otro.");
    });
  };
  return (
    <Ventana
      abierta={abierta} ancha titulo="Agregar números" bajada="Conectar un número aquí no lo quita de WAB: las dos apps reciben sus mensajes." error={buscar.error || conectar.error} alCerrar={alCerrar}
      alGuardar={(x) => void leer(String(x.get("waba")).trim())}
    >
      {!d && buscar.ocupado && <div className="flex items-center gap-2 text-muted-foreground" role="status"><Spinner />Buscando en Meta…</div>}
      {d?.cuentas.map((c) => (
        <section key={c.id} className="grid gap-2 rounded-lg border p-3">
          <div className="min-w-0">
            <h3 className="truncate font-medium">{c.nombre ?? "Cuenta de WhatsApp"}</h3>
            <p className="text-xs text-muted-foreground tabular-nums">{c.id}{c.otrasApps.length > 0 && ` · También la usa ${c.otrasApps.join(", ")}`}</p>
          </div>
          {c.numeros.map((n) => (
            <div key={n.id} className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1"><div className="truncate">{n.nombre ?? "Sin nombre"}</div><div className="text-xs text-muted-foreground tabular-nums">{n.telefono}</div></div>
              <Estado tono={(ESTADO[n.estado ?? ""] ?? ["", "nada" as const])[1]}>{(ESTADO[n.estado ?? ""] ?? [n.estado ?? "Sin leer"])[0]}</Estado>
              <Button type="button" size="sm" disabled={n.conectado || conectar.ocupado} onClick={() => void unir(c.id, n.id)}>{conectar.ocupado && cual === n.id && <Spinner data-icon="inline-start" />}{n.conectado ? "Ya está conectado" : "Conectar"}</Button>
            </div>
          ))}
          {!c.numeros.length && <p className="text-muted-foreground">Esta cuenta no tiene números.</p>}
        </section>
      ))}
      {d?.fallas.map((f) => <Aviso key={f.waba} tono="ojo">Cuenta {f.waba}: {f.error}</Aviso>)}
      {d && (
        <Field>
          <FieldLabel htmlFor="waba">¿No ves el número?</FieldLabel>
          <div className="flex gap-2"><Input id="waba" name="waba" inputMode="numeric" required placeholder="Identificador de la cuenta de WhatsApp" autoComplete="off" /><Button type="submit" variant="outline" disabled={buscar.ocupado}>{buscar.ocupado && <Spinner data-icon="inline-start" />}Buscar</Button></div>
          <FieldDescription>Está en el Administrador de WhatsApp, junto al nombre de la cuenta. Si tampoco aparece así, asigna esa cuenta al usuario del sistema (paso 3 de la guía).</FieldDescription>
        </Field>
      )}
    </Ventana>
  );
}

const ELEGIDO = "aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground";

function Editar({ abierta, n, alGuardar, alCerrar }: { abierta: boolean; n: Numero; alGuardar: (d: Conectado) => void; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const [segmentos, setSegmentos] = useState<Tipo[]>(n.segmentos);
  const [esferas, setEsferas] = useState<string[]>(n.esferas);
  const todas = useLectura<{ esferas: string[] }>("/seleccion/opciones").datos?.esferas ?? [];
  const guardar = async (d: FormData) => {
    if (await hacer(async () => alGuardar(await api(`/numeros/${n.id}`, { metodo: "PUT", cuerpo: { alias: d.get("alias"), por_dia: Number(d.get("por_dia")), segmentos, esferas } })))) alCerrar();
  };
  return (
    <Ventana abierta={abierta} titulo={nombreDe(n)} bajada={conEspacios(n.telefono)} accion="Guardar" ocupado={ocupado} error={error} alGuardar={(d) => void guardar(d)} alCerrar={alCerrar}>
      <FieldGroup>
        <Field><FieldLabel htmlFor="alias">Nombre en esta app</FieldLabel><Input id="alias" name="alias" maxLength={60} defaultValue={n.alias ?? ""} placeholder={n.nombre ?? undefined} autoComplete="off" />{n.via === "meta" && <FieldDescription>Solo se ve aquí. En WhatsApp se muestra «{n.nombre}».</FieldDescription>}</Field>
        <FieldSet>
          <FieldLegend variant="label">A quién le escribe</FieldLegend>
          <ToggleGroup multiple variant="outline" className="w-full flex-wrap" value={segmentos} onValueChange={(v) => setSegmentos(v as Tipo[])}>
            {(Object.keys(TIPOS) as Tipo[]).map((t) => <ToggleGroupItem key={t} value={t} className={ELEGIDO}>{TIPOS[t]}</ToggleGroupItem>)}
          </ToggleGroup>
          <FieldDescription>Sin elegir nada, este número no manda campañas: solo recibe y contesta.</FieldDescription>
        </FieldSet>
        <FieldSet>
          <FieldLegend variant="label">De qué esferas</FieldLegend>
          <ToggleGroup multiple variant="outline" className="w-full flex-wrap" value={esferas} onValueChange={(v) => setEsferas(v as string[])}>
            {[...new Set([...todas, ...n.esferas])].map((e) => <ToggleGroupItem key={e} value={e} className={ELEGIDO}>{titulo(e)}</ToggleGroupItem>)}
          </ToggleGroup>
          <FieldDescription>Si eliges alguna, será el número de esas esferas. Si no, les escribe a todas las que no tengan uno propio.</FieldDescription>
        </FieldSet>
        <Field>
          <FieldLabel htmlFor="por_dia">Cuántos mensajes al día, como máximo</FieldLabel>
          <Input id="por_dia" name="por_dia" type="number" min={1} max={5000} required defaultValue={n.por_dia} className="max-w-32 tabular-nums" />
          <FieldDescription>Empieza con 100 o 200 y sube cada semana si la calidad sigue alta.</FieldDescription>
        </Field>
      </FieldGroup>
    </Ventana>
  );
}

function TarjetaColibly({ c, usada, abrir, alCambiar }: { c: Colibly; usada: boolean; abrir: (a: Abierto) => void; alCambiar: (d: Conectado) => void }) {
  const { admin } = usePermiso();
  const { ocupado, error, hacer } = useEnvio();
  return (
    <Card>
      <CardHeader>
        <CardTitle><h3>Colibly</h3></CardTitle>
        <CardDescription>{c.organizacion}</CardDescription>
        {admin && <CardAction><Button variant="outline" size="sm" onClick={() => abrir({ que: "colibly" })}><KeyRoundIcon data-icon="inline-start" />Cambiar la llave</Button></CardAction>}
      </CardHeader>
      <CardContent className="grid gap-4">
        {c.problema && <Aviso tono="error">{c.problema} Mientras tanto no se puede leer ni enviar nada por ahí.</Aviso>}
        {error && <Aviso tono="error">{error}</Aviso>}
        <div className="flex flex-wrap gap-1.5">
          <Estado tono={c.avisos ? "bien" : "nada"}>{c.avisos ? "Manda sus avisos aquí" : "Los avisos se ponen al agregar un número"}</Estado>
          {c.avisos && <Estado tono={c.ultimo_aviso_en ? "bien" : "nada"}>{c.ultimo_aviso_en ? `Último aviso: ${fechaHora(c.ultimo_aviso_en)}` : "Todavía no llega ninguno"}</Estado>}
        </div>
      </CardContent>
      {admin && (
        <CardFooter className="flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => abrir({ que: "canales" })}><PlusIcon data-icon="inline-start" />Agregar números</Button>
          {!usada && <Button variant="ghost" size="sm" className="ml-auto text-muted-foreground" disabled={ocupado} onClick={() => void hacer(async () => alCambiar(await api("/numeros/colibly", { metodo: "DELETE" })))}>Quitar Colibly</Button>}
        </CardFooter>
      )}
    </Card>
  );
}

function FormaColibly({ abierta, cambia, alGuardar, alCerrar, alSeguir }: { abierta: boolean; cambia: boolean; alGuardar: (d: Conectado) => void; alCerrar: () => void; alSeguir: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const guardar = async (d: FormData) => {
    if (!(await hacer(async () => alGuardar(await api("/numeros/colibly", { metodo: "PUT", cuerpo: { llave: d.get("llave") } }))))) return;
    toast.success(cambia ? "Llave cambiada" : "Conectado con Colibly");
    if (cambia) alCerrar();
    else alSeguir();
  };
  return (
    <Ventana
      abierta={abierta} titulo={cambia ? "Cambiar la llave de Colibly" : "Conectar con Colibly"} accion={ocupado ? "Comprobando…" : "Comprobar y guardar"} ocupado={ocupado} error={error}
      bajada="Se comprueba con Colibly, se guarda cifrada y no se vuelve a mostrar." alGuardar={(d) => void guardar(d)} alCerrar={alCerrar}
    >
      <ol className="grid list-decimal gap-1.5 pl-5 text-sm text-muted-foreground">
        <li>En Colibly abre <a href="https://crm.colibly.com/integraciones/api" target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-4">Integraciones, API</a> y crea una llave nueva, solo para esta app.</li>
        <li>Dale estos permisos: <span className="font-mono text-xs text-foreground">conversations:read</span>, <span className="font-mono text-xs text-foreground">messages:send</span> y <span className="font-mono text-xs text-foreground">webhooks:manage</span>.</li>
        <li>Que valga para todos los números. Aquí después eliges cuáles usar.</li>
      </ol>
      <Field><FieldLabel htmlFor="llave-colibly">Llave</FieldLabel><Input id="llave-colibly" name="llave" type="password" required autoComplete="off" placeholder="sk_live_…" /></Field>
    </Ventana>
  );
}

interface Canal { id: string; nombre: string | null; telefono: string; tipo: string; estado: string; plantillas: boolean; conectado: boolean; en_meta: boolean }

function Canales({ abierta, alGuardar, alCerrar }: { abierta: boolean; alGuardar: (d: Conectado) => void; alCerrar: () => void }) {
  const { datos, error } = useLectura<{ canales: Canal[] }>("/numeros/colibly/canales");
  const { ocupado, error: falla, hacer } = useEnvio();
  const [listos, setListos] = useState<string[]>([]);
  const [cual, setCual] = useState("");
  const unir = async (id: string) => {
    setCual(id);
    if (!(await hacer(async () => alGuardar(await api("/numeros/colibly/canales", { metodo: "POST", cuerpo: { id } }))))) return;
    setListos((x) => [...x, id]);
    toast.success("Número conectado. Pruébalo antes de seguir con otro.");
  };
  return (
    <Ventana
      abierta={abierta} ancha titulo="Agregar números de Colibly" error={error || falla} alCerrar={alCerrar}
      bajada="Al conectar uno se crea en Colibly un webhook que solo manda aquí lo de ese número. Los webhooks que ya tienes no se tocan."
    >
      {!datos && !error && <div className="flex items-center gap-2 text-muted-foreground" role="status"><Spinner />Buscando en Colibly…</div>}
      {datos && !datos.canales.length && <p className="text-sm text-muted-foreground">Esa cuenta no tiene números que puedan mandar plantillas. Los conectados con código QR no sirven para campañas.</p>}
      <ul className="grid gap-2">
        {datos?.canales.map((c) => {
          const ya = c.conectado || listos.includes(c.id);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2.5">
              <div className="min-w-0 flex-1 basis-40"><div className="truncate font-medium">{c.nombre ?? "Sin nombre"}</div><div className="text-xs text-muted-foreground tabular-nums">{conEspacios(c.telefono)}{c.tipo === "coexistence" && " · también en el teléfono"}</div></div>
              {ya ? <Estado tono="bien">Ya está aquí</Estado> : c.en_meta ? <Estado tono="nada">Ya está directo con Meta</Estado> : (
                <>
                  {c.estado !== "CONNECTED" && <Estado tono={ESTADO[c.estado]?.[1] ?? "nada"}>{ESTADO[c.estado]?.[0] ?? c.estado}</Estado>}
                  <Button type="button" size="sm" disabled={ocupado} onClick={() => void unir(c.id)}>{ocupado && cual === c.id && <Spinner data-icon="inline-start" />}Conectar</Button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {datos?.canales.some((c) => c.tipo === "coexistence") && <p className="text-sm text-muted-foreground">«También en el teléfono» es el WhatsApp que usa una persona. Si manda campañas, las respuestas le llegan también a ella, y una mala calidad afecta a su propio número.</p>}
    </Ventana>
  );
}

function Activar({ abierta, n, alGuardar, alCerrar }: { abierta: boolean; n: Numero; alGuardar: (d: Conectado) => void; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const guardar = async (d: FormData) => {
    if (!(await hacer(async () => alGuardar(await api(`/numeros/${n.id}/activar`, { metodo: "POST", cuerpo: { pin: d.get("pin") } }))))) return;
    toast.success("Número activado");
    alCerrar();
  };
  return (
    <Ventana abierta={abierta} titulo={`Activar ${nombreDe(n)}`} bajada="Solo para un número recién agregado a Meta. Si ya funciona en WAB, no lo actives otra vez." accion="Activar" ocupado={ocupado} error={error} alGuardar={(d) => void guardar(d)} alCerrar={alCerrar}>
      <Field>
        <FieldLabel htmlFor="pin">PIN de 6 números</FieldLabel>
        <Input id="pin" name="pin" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoComplete="off" />
        <FieldDescription>Si el número ya tenía verificación en dos pasos, usa ese PIN. Si no, inventa uno y guárdalo: Meta lo pide para mover el número. Meta permite 10 intentos cada 72 horas.</FieldDescription>
      </Field>
    </Ventana>
  );
}

interface Prueba { mensajes: { telefono: string; nombre: string | null; tipo: string; texto: string | null; fecha: string }[]; enviados: { id: string; telefono: string; estado: string; error: string | null; fecha: string }[] }

function Probar({ n, alCerrar }: { n: Numero; alCerrar: () => void }) {
  const { datos, error, releer } = useLectura<Prueba>(`/numeros/${n.id}/prueba`);
  const { ocupado, error: falla, hacer } = useEnvio();
  useEffect(() => {
    const reloj = setInterval(releer, 3000);
    return () => clearInterval(reloj);
  }, [releer]);
  const contestar = (t: string) => hacer(async () => {
    await api(`/numeros/${n.id}/prueba`, { metodo: "POST", cuerpo: { telefono: t } });
    releer();
  });
  return (
    <Ventana abierta titulo={`Probar ${nombreDe(n)}`} bajada="Comprueba que los mensajes llegan aquí y que se puede contestar. No cuesta." error={error || falla} alCerrar={alCerrar}>
      <ol className="grid gap-4">
        <li className="grid gap-1"><span className="font-medium">1. Escríbele desde tu WhatsApp</span><span className="text-muted-foreground tabular-nums">Manda «hola» a {conEspacios(n.telefono)}. Si el número también está en WAB, revisa que llegue a los dos lados.</span></li>
        <li className="grid gap-2">
          <span className="font-medium">2. Espera a que aparezca aquí</span>
          {!datos?.mensajes.length && <span className="flex items-center gap-2 text-muted-foreground" role="status"><Spinner />Esperando un mensaje…</span>}
          {datos?.mensajes.map((m) => (
            <div key={m.telefono} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
              <div className="min-w-0 flex-1"><div className="truncate">{m.nombre ?? telefono(m.telefono)}: {contenido(m)}</div><div className="text-xs text-muted-foreground tabular-nums">{telefono(m.telefono)} · {fechaHora(m.fecha)}</div></div>
              <Button type="button" size="sm" disabled={ocupado} onClick={() => void contestar(m.telefono)}>Contestar</Button>
            </div>
          ))}
        </li>
        <li className="grid gap-2">
          <span className="font-medium">3. Contéstate con el mensaje de prueba</span>
          {!datos?.enviados.length && <span className="text-muted-foreground">Usa Contestar solo en tu propio teléfono.</span>}
          {datos?.enviados.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-2 tabular-nums"><Estado tono={(ENTREGA[m.estado] ?? ["", "nada" as const])[1]}>{ENTREGA[m.estado]?.[0] ?? m.estado}</Estado><span className="text-muted-foreground">{telefono(m.telefono)} · {fechaHora(m.fecha)}</span>{m.error && <span className="w-full text-destructive">{m.error}</span>}</div>
          ))}
        </li>
      </ol>
    </Ventana>
  );
}
