import { ArchiveIcon, DownloadIcon, ImagePlusIcon, PencilIcon, UploadIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "../api";
import { useEnvio, useLectura, usePermiso } from "../estado";
import { frase } from "../formato";
import { Aviso, Elegir, Filtro, Filtros, Pagina, Vacio, Ventana } from "../piezas";
import { Enlace, ir, ponerConsulta, useRuta } from "../ruta";
import { Compositor } from "./Compositor";
import { type Arte, type Equipo, Foto, SubirImagen, urlImagen } from "./comun";

export function Artes() {
  const { camino } = useRuta();
  const [, , cual] = camino.split("/");
  return cual ? <Compositor key={cual} id={cual === "nuevo" ? null : Number(cual)} /> : <Galeria />;
}

function Galeria() {
  const { edita } = usePermiso();
  const { consulta } = useRuta();
  const archivados = consulta.get("ver") === "archivados";
  const equipo = consulta.get("equipo") ?? "";
  const { datos, error, releer } = useLectura<{ artes: Arte[] }>(`/artes${archivados ? "?archivados=si" : ""}`);
  const equipos = useLectura<{ equipos: Equipo[] }>("/equipos").datos?.equipos ?? [];
  const [subiendo, setSubiendo] = useState(false);
  const artes = datos?.artes.filter((a) => !equipo || String(a.equipo) === equipo);
  return (
    <Pagina
      titulo="Artes"
      acciones={edita && <>
        <Button variant="outline" onClick={() => setSubiendo(true)}><UploadIcon data-icon="inline-start" />Subir uno</Button>
        <Button onClick={() => ir("/artes/nuevo")}><ImagePlusIcon data-icon="inline-start" />Crear arte</Button>
      </>}
    >
      <Filtros activos={(equipo ? 1 : 0) + (archivados ? 1 : 0)} alLimpiar={() => ir("/artes")}>
        <Filtro titulo="Equipo" todos="Todos los equipos" valor={equipo} valores={equipos.map((e) => [String(e.id), frase(e.nombre)])} alElegir={(v) => ponerConsulta({ equipo: v })} />
        <Filtro titulo="Ver" todos="En uso" valor={archivados ? "archivados" : ""} valores={[["archivados", "Archivados"]]} alElegir={(v) => ponerConsulta({ ver: v })} />
      </Filtros>
      {error && <Aviso tono="error">{error}</Aviso>}
      {!datos && !error && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Cargando">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-72 rounded-xl" />)}</div>}
      {artes?.length === 0 && (
        <Vacio icono={<ImagePlusIcon />} titulo={archivados || equipo ? "Ningún arte coincide" : "Todavía no hay artes"} accion={edita && !archivados && <Button onClick={() => ir("/artes/nuevo")}>Crear arte</Button>}>
          {!archivados && !equipo && "La IA hace solo el fondo. El equipo es tu foto real, y el precio sale de Equipos."}
        </Vacio>
      )}
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">{artes?.map((a) => <Tarjeta key={a.id} a={a} alCambiar={releer} />)}</div>
      {edita && <Subir key={`${subiendo}`} abierta={subiendo} equipos={equipos} alGuardar={() => { setSubiendo(false); releer(); }} alCerrar={() => setSubiendo(false)} />}
    </Pagina>
  );
}

function Tarjeta({ a, alCambiar }: { a: Arte; alCambiar: () => void }) {
  const { edita } = usePermiso();
  const { ocupado, error, hacer } = useEnvio();
  const versiones = ([["Cuadrada", a.cuadrado], ["Horizontal", a.horizontal]] as const).filter(([, i]) => i);
  return (
    <Card className="pt-0">
      <Foto id={versiones[0]![1]!} alt={a.nombre} className="aspect-square w-full border-b bg-muted/40" />
      <CardContent className="grid gap-2">
        <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><h2 className="truncate font-medium">{a.nombre}</h2><p className="truncate text-sm text-muted-foreground">{a.equipo_nombre ? frase(a.equipo_nombre) : "Sin equipo"}{a.origen === "subido" && " · Subido terminado"}</p></div>{edita && <Button variant="ghost" size="icon-sm" className="-mt-1 -mr-1" disabled={ocupado} aria-label={a.archivado ? "Sacar del archivo" : "Archivar"} title={a.archivado ? "Sacar del archivo" : "Archivar"} onClick={() => void hacer(async () => { await api(`/artes/${a.id}/archivado`, { metodo: "PUT", cuerpo: { archivado: !a.archivado } }); toast.success(a.archivado ? "De vuelta con los demás" : "Arte archivado"); alCambiar(); })}><ArchiveIcon /></Button>}</div>
        {a.aviso && <Aviso tono="error">{a.aviso}</Aviso>}
        {error && <Aviso tono="error">{error}</Aviso>}
      </CardContent>
      <CardFooter className="mt-auto flex-wrap gap-2">
        {edita && a.origen === "compuesto" && <Enlace a={`/artes/${a.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}><PencilIcon data-icon="inline-start" />Cambiar</Enlace>}
        {versiones.map(([n, i]) => <a key={n} href={urlImagen(i!)} download={`${a.nombre} ${n.toLowerCase()}.jpg`} aria-label={`Descargar ${n.toLowerCase()}`} className={buttonVariants({ variant: "ghost", size: "sm" })}><DownloadIcon data-icon="inline-start" />{n}</a>)}
      </CardFooter>
    </Card>
  );
}

function Subir({ abierta, equipos, alGuardar, alCerrar }: { abierta: boolean; equipos: Equipo[]; alGuardar: () => void; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const [equipo, setEquipo] = useState("ninguno");
  const [imagen, setImagen] = useState<{ id: string; ancho: number; alto: number }>();
  const guardar = async (d: FormData) => {
    const cuadrada = imagen!.ancho / imagen!.alto < 1.3;
    const cuerpo = { nombre: d.get("nombre"), empresa: null, equipo: equipo === "ninguno" ? null : Number(equipo), cuadrado: cuadrada ? imagen!.id : null, horizontal: cuadrada ? null : imagen!.id, receta: null, precio: null };
    if (await hacer(() => api("/artes", { metodo: "POST", cuerpo }))) alGuardar();
  };
  return (
    <Ventana abierta={abierta} titulo="Subir un arte terminado" accion="Guardar" desactivada={!imagen} ocupado={ocupado} error={error} alGuardar={(d) => void guardar(d)} alCerrar={alCerrar}>
      <FieldGroup>
        <Field>
          <FieldLabel>Imagen</FieldLabel>
          {imagen && <Foto id={imagen.id} alt="Arte subido" className="max-h-60 rounded-lg border" />}
          <SubirImagen lado={2000} alSubir={setImagen}>{imagen ? "Cambiar imagen" : "Elegir imagen"}</SubirImagen>
          {imagen && Math.min(imagen.ancho, imagen.alto) < 600 && <Aviso tono="ojo">Es pequeña ({imagen.ancho} × {imagen.alto}) y puede verse borrosa.</Aviso>}
          <FieldDescription>La app no puede leer lo que dice una imagen: revisa tú que el precio y la vigencia sean correctos.</FieldDescription>
        </Field>
        <Field><FieldLabel htmlFor="arte-nombre">Nombre</FieldLabel><Input id="arte-nombre" name="nombre" required minLength={2} maxLength={80} autoComplete="off" /></Field>
        <Field><FieldLabel htmlFor="arte-equipo">Equipo</FieldLabel><Elegir id="arte-equipo" valor={equipo} valores={[["ninguno", "Ninguno en particular"], ...equipos.map((e): [string, string] => [String(e.id), frase(e.nombre)])]} alCambiar={setEquipo} /></Field>
      </FieldGroup>
    </Ventana>
  );
}
