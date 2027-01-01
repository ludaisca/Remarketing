import { BanIcon, FileUpIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api, subir } from "../api";
import { useEnvio, useEstado, useLectura, usePermiso } from "../estado";
import { cuantos, diaCalendario, fecha, fechaHora, telefono, titulo } from "../formato";
import { Aviso, Buscador, Cajon, Confirmar, Dato, Filtro, Pagina, Paginas, useUltimo, Vacio, Ventana } from "../piezas";
import { ir, ponerConsulta, useRuta } from "../ruta";
import { type Columna, Doble, Tabla } from "../Tabla";

type Origen = "nota" | "persona" | "respuesta" | "importado";
interface Fila { telefono: string; origen: Origen; detalle: string; nota: string | null; cambiado_en: string; nombre: string | null }

const ORIGENES: Record<Origen, string> = { nota: "Nota en Limenka", respuesta: "Lo pidió por WhatsApp", persona: "Lo marcó alguien aquí", importado: "Viene de WAB" };
const COLUMNAS: Columna<Fila>[] = [
  { titulo: "Persona", ver: (f) => <Doble arriba={<span className="font-medium">{titulo(f.nombre)}</span>} abajo={telefono(f.telefono)} /> },
  { titulo: "Motivo", ver: (f) => <Doble arriba={f.detalle} abajo={f.nota ? `“${f.nota}”` : "Sin nota"} />, desde: "sm", clase: "max-w-64 @5xl/tabla:max-w-md" },
  { titulo: "Origen", ver: (f) => ORIGENES[f.origen], desde: "md" },
  { titulo: "Desde", ver: (f) => fecha(f.cambiado_en), desde: "sm", numero: true },
];

export function Bajas() {
  const { consulta } = useRuta();
  const { admin, edita } = usePermiso();
  const busqueda = consulta.toString();
  const { datos: r, error, cargando, releer } = useLectura<{ total: number; pagina: number; porPagina: number; filas: Fila[]; previos: { total: number; ultimo: string | null } }>(`/bajas?${busqueda}`);
  const { refrescarSeleccion } = useEstado();
  const [abierto, setAbierto] = useState<Fila>();
  const [ventana, setVentana] = useState<"agregar" | "importar">();
  const [preguntando, setPreguntando] = useState(false);
  const visto = useUltimo(abierto);
  const envio = useEnvio();
  const valor = (k: string) => consulta.get(k) ?? "";
  const conFiltros = [...consulta.keys()].some((k) => k !== "pagina");
  const limpiar = () => ir("/bajas");

  const marcar = async (t: string, activo: boolean) => {
    const bien = await envio.hacer(() => api(`/seleccion/bloqueo/${encodeURIComponent(t)}`, { metodo: "PUT", cuerpo: { activo } }));
    if (!bien) return;
    toast.success(activo ? "Marcado como No contactar" : "Se quitó No contactar");
    setVentana(undefined);
    setAbierto(undefined);
    releer();
  };
  const importar = async (d: FormData) => {
    const bien = await envio.hacer(async () => {
      const x = await subir<{ bajas: number; envios: number; omitidos: number }>("/bajas/importar", d.get("archivo") as File, "text/csv");
      toast.success(`Se leyeron ${cuantos(x.bajas, "baja", "bajas")} y ${cuantos(x.envios, "fecha de envío", "fechas de envío")}${x.omitidos ? `. Sin usar: ${cuantos(x.omitidos, "renglón", "renglones")}` : ""}`);
    });
    if (!bien) return;
    setVentana(undefined);
    releer();
    void refrescarSeleccion();
  };

  return (
    <Pagina
      titulo="No contactar" fija
      acciones={<>
        {admin && <Button variant="outline" onClick={() => setVentana("importar")}><FileUpIcon data-icon="inline-start" /><span className="max-sm:sr-only">Importar de WAB</span></Button>}
        {edita && <Button onClick={() => setVentana("agregar")}><PlusIcon data-icon="inline-start" />Agregar</Button>}
      </>}
    >
      <div role="search" className="flex flex-wrap items-center gap-2">
        <Buscador valor={valor("texto")} pista="Nombre o teléfono" alCambiar={(t) => ponerConsulta({ texto: t }, true)} />
        <Filtro titulo="Origen" todos="Todos los orígenes" valor={valor("origen")} valores={Object.entries(ORIGENES)} alElegir={(v) => ponerConsulta({ origen: v })} />
        {conFiltros && <Button variant="ghost" onClick={limpiar}>Quitar filtros</Button>}
      </div>
      {error && <Aviso tono="error">{error}</Aviso>}
      <Tabla
        nombre="No contactar" columnas={COLUMNAS} filas={r?.filas} clave={(f) => f.telefono} abierta={abierto?.telefono} alAbrir={(f) => () => setAbierto(f)} resumen={(f) => f.detalle}
        cargando={cargando} pagina={busqueda}
        vacio={<Vacio icono={<BanIcon />} titulo={conFiltros ? "Nadie coincide" : "Nadie ha pedido la baja"} accion={conFiltros && <Button variant="outline" onClick={limpiar}>Quitar filtros</Button>} />}
      />
      {r && <Paginas {...r} alCambiar={(p) => ponerConsulta({ pagina: p > 1 ? String(p) : null })} />}
      {r && r.previos.total > 0 && <p className="text-sm text-muted-foreground tabular-nums">Última campaña anotada en {cuantos(r.previos.total, "teléfono", "teléfonos")}; la más reciente es del {diaCalendario(r.previos.ultimo!)}. Esperan 30 días.</p>}

      <Cajon abierto={abierto !== undefined} titulo={titulo(visto?.nombre)} bajada={telefono(visto?.telefono ?? null)} alCerrar={() => setAbierto(undefined)}>
        {visto && (
          <>
            {envio.error && <Aviso tono="error">{envio.error}</Aviso>}
            <dl className="grid gap-4 text-sm">
              <Dato titulo="Motivo"><span className="whitespace-normal">{visto.detalle}</span></Dato>
              {visto.nota && <Dato titulo="Lo que dijo"><span className="whitespace-pre-wrap">{visto.nota}</span></Dato>}
              <Dato titulo="Origen">{ORIGENES[visto.origen]}</Dato>
              <Dato titulo="Desde">{fechaHora(visto.cambiado_en)}</Dato>
            </dl>
            {edita && <Button variant="outline" className="self-start" disabled={envio.ocupado} onClick={() => setPreguntando(true)}>Quitar la marca</Button>}
          </>
        )}
      </Cajon>
      <Confirmar abierto={preguntando} titulo="¿Quitar No contactar?" accion="Quitar la marca" alConfirmar={() => void marcar(visto!.telefono, false)} alCerrar={() => setPreguntando(false)}>
        {titulo(visto?.nombre)} podrá volver a entrar a la lista si cumple las demás reglas. Hazlo solo si la persona lo pidió o si fue un error.
      </Confirmar>
      <Ventana
        abierta={ventana === "agregar"} titulo="Agregar a No contactar" bajada="No se le escribirá desde ningún número." accion="Agregar" ocupado={envio.ocupado} error={envio.error}
        alGuardar={(d) => void marcar(String(d.get("telefono")).replace(/\D/g, "").slice(-10), true)} alCerrar={() => setVentana(undefined)}
      >
        <Field><FieldLabel htmlFor="telefono-baja">Teléfono</FieldLabel><Input id="telefono-baja" name="telefono" type="tel" required minLength={10} placeholder="10 dígitos" autoComplete="off" /></Field>
      </Ventana>
      <Ventana
        abierta={ventana === "importar"} titulo="Importar de WAB" bajada="Trae a quien pidió la baja o está bloqueado, y la fecha de la última campaña de cada teléfono." accion="Importar" ocupado={envio.ocupado} error={envio.error}
        alGuardar={(d) => void importar(d)} alCerrar={() => setVentana(undefined)}
      >
        <Field>
          <FieldLabel htmlFor="archivo">Archivo CSV</FieldLabel>
          <Input id="archivo" name="archivo" type="file" accept=".csv,text/csv" required />
          <FieldDescription>Lleva las columnas telefono, tipo y fecha. El tipo es baja, bloqueado o envio; la fecha, AAAA-MM-DD, solo hace falta en los envíos. Se puede importar varias veces: lo que alguien ya cambió aquí no se toca.</FieldDescription>
        </Field>
      </Ventana>
    </Pagina>
  );
}
