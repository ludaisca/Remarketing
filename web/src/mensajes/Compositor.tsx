import { SparklesIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { afirmaciones, promocionVigente } from "../../../servidor/copys/revisar";
import { api, subir } from "../api";
import { mensajeDe, useEnvio, useLectura, usePermiso } from "../estado";
import { diaLargo, frase } from "../formato";
import { Aviso, Elegir, Pagina } from "../piezas";
import { Enlace, ir } from "../ruta";
import { aArchivo, type Arte, type Empresa, type Equipo, Foto } from "./comun";
import { abrirImagen, cargarLetra, dibujar, type Forma, FORMATOS, type Receta, recortarFondo, sinOrilla } from "./componer";

interface Fondo { id: number; imagen: string; indicacion: string }
const ESCENAS = ["consultorio claro con ventanal y piso de madera", "sala de estudios limpia con luz de día", "quirófano moderno desenfocado", "recepción de clínica privada con plantas", "pared lisa con luz suave y piso mate"];

export function Compositor({ id }: { id: number | null }) {
  const { edita } = usePermiso();
  const equipos = useLectura<{ hoy: string; equipos: Equipo[] }>("/equipos");
  const empresas = useLectura<{ empresas: Empresa[] }>("/empresas");
  const artes = useLectura<{ artes: Arte[] }>("/artes");
  const volver = <Enlace a="/artes" className={buttonVariants({ variant: "ghost" })}>Todos los artes</Enlace>;
  const titulo = id === null ? "Crear arte" : "Cambiar arte";
  const error = equipos.error || empresas.error || artes.error;
  if (!edita) return <Pagina titulo={titulo} acciones={volver}><Aviso tono="ojo">Tu usuario es de solo lectura.</Aviso></Pagina>;
  if (error) return <Pagina titulo={titulo} acciones={volver}><Aviso tono="error">{error}</Aviso></Pagina>;
  if (!equipos.datos || !empresas.datos || !artes.datos) return <Pagina titulo={titulo} acciones={volver}><Skeleton className="h-96 rounded-xl" role="status" aria-label="Cargando" /></Pagina>;
  const arte = artes.datos.artes.find((a) => a.id === id);
  const falta = !equipos.datos.equipos.length || !empresas.datos.empresas.length ? "Primero agrega una empresa y un equipo en Equipos." : id !== null && !arte?.receta ? "Este arte no existe, está archivado o se subió terminado." : null;
  if (falta) return <Pagina titulo={titulo} acciones={volver}><Aviso tono="ojo">{falta}</Aviso></Pagina>;
  return <Mesa titulo={titulo} volver={volver} arte={arte} hoy={equipos.datos.hoy} equipos={equipos.datos.equipos} empresas={empresas.datos.empresas} />;
}

const dinero = (n: number) => `$${new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(n)}`;
const recetaDe = (e: Equipo, hoy: string): Receta => {
  const promo = promocionVigente(e, hoy) && e.promo_precio !== null;
  return {
    titulo: frase(e.nombre), apoyo: "", precio: promo ? "promo" : e.precio === null ? "ninguno" : "lista", nota: promo ? `Promoción válida hasta el ${diaLargo(e.promo_hasta!)}` : "",
    foto: e.fotos[0] ?? null, recortar: true, escala: 1, fondo: null, oscuro: false,
  };
};

function Mesa({ titulo, volver, arte, hoy, equipos, empresas }: { titulo: string; volver: React.ReactNode; arte: Arte | undefined; hoy: string; equipos: Equipo[]; empresas: Empresa[] }) {
  const [equipoId, setEquipoId] = useState(arte?.equipo ?? (equipos.find((e) => e.activo) ?? equipos[0]!).id);
  const [empresaId, setEmpresaId] = useState(arte?.empresa ?? empresas[0]!.id);
  const equipo = equipos.find((e) => e.id === equipoId)!;
  const empresa = empresas.find((e) => e.id === empresaId)!;
  const [r, setR] = useState<Receta>(() => (arte?.receta as Receta | undefined) ?? recetaDe(equipo, hoy));
  const [nombre, setNombre] = useState(arte?.nombre ?? "");
  const [problema, setProblema] = useState("");
  const [sinFondoBlanco, setSinFondoBlanco] = useState(false);
  const lienzos = { cuadrado: useRef<HTMLCanvasElement>(null), horizontal: useRef<HTMLCanvasElement>(null) };
  const guardando = useEnvio();
  const poner = (x: Partial<Receta>) => setR((v) => ({ ...v, ...x }));

  const vigente = promocionVigente(equipo, hoy) && equipo.promo_precio !== null;
  // Si la promoción venció desde que se hizo, no se vuelve a dibujar su precio.
  const cual = r.precio === "promo" && !vigente ? (equipo.precio === null ? "ninguno" : "lista") : r.precio === "lista" && equipo.precio === null ? "ninguno" : r.precio;
  const monto = cual === "promo" ? equipo.promo_precio : cual === "lista" ? equipo.precio : null;

  const avisos = afirmaciones([r.titulo, r.apoyo, r.nota].join("\n"), equipo, hoy);

  const pintar = async (vivo: () => boolean) => {
    const [logo, foto, fondo] = await Promise.all([empresa.logo, r.foto, r.fondo].map((i) => (i ? abrirImagen(i) : null)));
    await cargarLetra();
    if (!vivo()) return;
    const recortada = foto && r.recortar ? recortarFondo(foto) : null;
    setSinFondoBlanco(Boolean(foto && r.recortar && !recortada));
    for (const forma of ["cuadrado", "horizontal"] as const) {
      dibujar(lienzos[forma].current!, forma, {
        receta: { ...r, recortar: Boolean(recortada) }, color: empresa.color, logo: logo ? sinOrilla(logo) : null, foto: recortada ?? foto ?? null, fondo: fondo ?? null,
        precio: monto === null ? null : { grande: dinero(monto), moneda: equipo.moneda, antes: cual === "promo" && equipo.precio !== null ? dinero(equipo.precio) : null },
      });
    }
    setProblema("");
  };
  const llave = JSON.stringify([r, equipoId, empresaId, monto]);
  useEffect(() => {
    let vivo = true;
    // Espera un momento para no recortar la foto con cada letra.
    const reloj = setTimeout(() => void pintar(() => vivo).catch((e: unknown) => vivo && setProblema(mensajeDe(e, "No se pudo dibujar el arte."))), 120);
    return () => {
      vivo = false;
      clearTimeout(reloj);
    };
  }, [llave]);

  const guardar = () => guardando.hacer(async () => {
    await pintar(() => true);
    const [cuadrado, horizontal] = await Promise.all((["cuadrado", "horizontal"] as const).map(async (f) => (await subir<{ id: string }>("/imagenes", await aArchivo(lienzos[f].current!, "image/jpeg"))).id));
    const cuerpo = { nombre: nombre.trim() || frase(equipo.nombre), empresa: empresaId, equipo: equipoId, cuadrado, horizontal, receta: { ...r, precio: cual }, precio: monto };
    await api(arte ? `/artes/${arte.id}` : "/artes", { metodo: arte ? "PUT" : "POST", cuerpo });
    toast.success(arte ? "Arte guardado. Los copys que usaban la versión anterior la conservan." : "Arte guardado");
    ir("/artes");
  });

  return (
    <Pagina titulo={titulo} acciones={<>{volver}<Button disabled={guardando.ocupado || Boolean(problema)} onClick={() => void guardar()}>{guardando.ocupado && <Spinner data-icon="inline-start" />}Guardar</Button></>}>
      {(problema || guardando.error) && <Aviso tono="error">{problema || guardando.error}</Aviso>}
      {avisos.length > 0 && <Aviso tono={avisos.some((h) => h.grave) ? "error" : "ojo"}>{avisos.map((h) => h.texto).join(" ")}</Aviso>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="grid min-w-0 gap-4 max-lg:order-2">
          <Card>
            <CardHeader><CardTitle><h2>Contenido</h2></CardTitle></CardHeader>
            <CardContent>
              <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field><FieldLabel htmlFor="a-equipo">Equipo</FieldLabel><Elegir id="a-equipo" valor={String(equipoId)} valores={equipos.filter((e) => e.activo || e.id === equipoId).map((e) => [String(e.id), frase(e.nombre)])} alCambiar={(v) => { const e = equipos.find((x) => String(x.id) === v)!; setEquipoId(e.id); setR((x) => ({ ...recetaDe(e, hoy), fondo: x.fondo, oscuro: x.oscuro })); }} /></Field>
                  <Field><FieldLabel htmlFor="a-empresa">Empresa</FieldLabel><Elegir id="a-empresa" valor={String(empresaId)} valores={empresas.map((e) => [String(e.id), e.nombre])} alCambiar={(v) => setEmpresaId(Number(v))} /></Field>
                </div>
                <Field><FieldLabel htmlFor="a-titulo">Título</FieldLabel><Textarea id="a-titulo" rows={2} maxLength={90} value={r.titulo} onChange={(e) => poner({ titulo: e.target.value })} /></Field>
                <Field><FieldLabel htmlFor="a-apoyo">Frase de apoyo (opcional)</FieldLabel><Input id="a-apoyo" maxLength={120} value={r.apoyo} onChange={(e) => poner({ apoyo: e.target.value })} autoComplete="off" /><FieldDescription>Solo algo que esté en «Lo que se puede decir» del equipo.</FieldDescription></Field>
                <Field>
                  <FieldLabel htmlFor="a-precio">Precio</FieldLabel>
                  <Elegir
                    id="a-precio" valor={cual} alCambiar={(v) => poner({ precio: v as Receta["precio"] })}
                    valores={[...(vigente ? [["promo", `Promoción: ${dinero(equipo.promo_precio!)} ${equipo.moneda}`] as [string, string]] : []), ...(equipo.precio !== null ? [["lista", `De lista: ${dinero(equipo.precio)} ${equipo.moneda}`] as [string, string]] : []), ["ninguno", "No mostrarlo"]]}
                  />
                  <FieldDescription>Sale de Equipos. Si cambia, este arte se marca solo.</FieldDescription>
                </Field>
                <Field><FieldLabel htmlFor="a-nota">Nota al pie (opcional)</FieldLabel><Input id="a-nota" maxLength={140} value={r.nota} onChange={(e) => poner({ nota: e.target.value })} autoComplete="off" /></Field>
              </FieldGroup>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle><h2>Foto del equipo</h2></CardTitle></CardHeader>
            <CardContent className="grid gap-4">
              {equipo.fotos.length ? <Miniaturas nombre="Foto" ids={equipo.fotos} elegida={r.foto} alElegir={(foto) => poner({ foto })} /> : <Aviso tono="ojo">Este equipo no tiene fotos. Agrégalas en Equipos: la IA no dibuja equipos, para no inventar uno que no vendes.</Aviso>}
              {r.foto && <>
                <Field orientation="horizontal"><Switch id="a-recortar" checked={r.recortar} onCheckedChange={(recortar) => poner({ recortar })} /><FieldLabel htmlFor="a-recortar">Quitar el fondo blanco</FieldLabel></Field>
                {sinFondoBlanco && <p className="text-sm text-muted-foreground">Esta foto no tiene fondo blanco, así que va dentro de un recuadro.</p>}
                <Field><FieldLabel htmlFor="a-escala">Tamaño</FieldLabel><input id="a-escala" type="range" min={0.6} max={1.3} step={0.05} value={r.escala} onChange={(e) => poner({ escala: Number(e.target.value) })} className="w-full accent-primary" /></Field>
              </>}
            </CardContent>
          </Card>
          <Fondos color={empresa.color} r={r} poner={poner} />
        </div>

        <div className="grid min-w-0 gap-4 max-lg:order-1 lg:sticky lg:top-20">
          {(["cuadrado", "horizontal"] as Forma[]).map((f) => (
            <figure key={f} className="grid gap-1.5">
              <canvas ref={lienzos[f]} role="img" aria-label={`Vista ${f === "cuadrado" ? "cuadrada" : "horizontal"}: ${r.titulo}`} className={f === "cuadrado" ? "aspect-square w-full max-w-md rounded-lg border" : "aspect-[1200/628] w-full max-w-xl rounded-lg border"} />
              <figcaption className="text-xs text-muted-foreground tabular-nums">{f === "cuadrado" ? "Cuadrada" : "Horizontal"}, {FORMATOS[f].ancho} × {FORMATOS[f].alto}</figcaption>
            </figure>
          ))}
          <Field className="max-w-md"><FieldLabel htmlFor="a-nombre">Nombre para encontrarlo</FieldLabel><Input id="a-nombre" maxLength={80} value={nombre} placeholder={frase(equipo.nombre)} onChange={(e) => setNombre(e.target.value)} autoComplete="off" /></Field>
        </div>
      </div>
    </Pagina>
  );
}

function Miniaturas({ nombre, ids, elegida, alElegir }: { nombre: string; ids: string[]; elegida: string | null; alElegir: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {ids.map((i, n) => <button key={i} type="button" aria-pressed={i === elegida} aria-label={`${nombre} ${n + 1}`} onClick={() => alElegir(i)} className="overflow-hidden rounded-lg border outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary"><Foto id={i} alt="" className="h-16 w-20 object-cover" /></button>)}
    </div>
  );
}

function Fondos({ color, r, poner }: { color: string; r: Receta; poner: (x: Partial<Receta>) => void }) {
  const { datos, poner: cambiar } = useLectura<{ fondos: Fondo[] }>("/artes/fondos");
  const { ocupado, error, hacer } = useEnvio();
  const [escena, setEscena] = useState(ESCENAS[0]!);
  const crear = () => hacer(async () => {
    const d = await api<{ fondos: Fondo[] }>("/artes/fondos", { metodo: "POST", cuerpo: { indicacion: escena, color } });
    cambiar(d);
    poner({ fondo: d.fondos[0]!.imagen });
  });
  return (
    <Card>
      <CardHeader><CardTitle><h2>Fondo</h2></CardTitle></CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={r.fondo === null} onClick={() => poner({ fondo: null })} className="h-16 w-20 rounded-lg border text-xs outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary">Color de la marca</button>
          <Miniaturas nombre="Fondo" ids={(datos?.fondos ?? []).slice(0, 11).map((f) => f.imagen)} elegida={r.fondo} alElegir={(fondo) => poner({ fondo })} />
        </div>
        <Field orientation="horizontal"><Switch id="a-oscuro" checked={r.oscuro} onCheckedChange={(oscuro) => poner({ oscuro })} /><FieldLabel htmlFor="a-oscuro">Versión oscura</FieldLabel></Field>
        <Field>
          <FieldLabel htmlFor="a-escena">Crear un fondo nuevo con IA</FieldLabel>
          <Textarea id="a-escena" rows={2} maxLength={300} value={escena} onChange={(e) => setEscena(e.target.value)} />
          <div className="flex flex-wrap gap-1.5">{ESCENAS.map((e) => <Button key={e} type="button" variant="secondary" size="xs" onClick={() => setEscena(e)}>{frase(e.split(" con ")[0])}</Button>)}</div>
          <FieldDescription>Solo el lugar, sin equipos ni personas. Cuesta unos 5 centavos de dólar y queda guardado para otros artes.</FieldDescription>
        </Field>
        {error && <Aviso tono="error">{error}</Aviso>}
        <Button type="button" variant="outline" className="justify-self-start" disabled={ocupado || escena.trim().length < 5} onClick={() => void crear()}>{ocupado ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}{ocupado ? "Creando el fondo…" : "Crear fondo"}</Button>
      </CardContent>
    </Card>
  );
}
