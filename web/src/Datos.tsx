import { DatabaseIcon, SearchXIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { api } from "./api";
import { mensajeDe, useEstado } from "./estado";
import { FiltroFechas } from "./fechas";
import { Ficha } from "./Ficha";
import { fecha, fechaHora, frase, telefono, titulo } from "./formato";
import { Aviso, Buscador, Cajon, EtiquetaTipo, Filtro, Filtros, Pagina, Paginas, useUltimo, Vacio } from "./piezas";
import { Enlace, ir, ponerConsulta, useRuta } from "./ruta";
import { type Columna, Doble, Tabla } from "./Tabla";

export interface Producto { sku: string | null; producto: string | null; cantidad: number | null }
interface Fila {
  id: string; nombre?: string; contacto_id?: string; contacto?: string | null; telefono?: string | null; es_cliente?: boolean; es_oportunidad?: boolean;
  fase?: string | null; categoria?: string | null; categorias?: string[]; perfil?: string | null; esfera?: string | null; ejecutivo?: string | null;
  creado_en?: string | null; aprobado_en?: string | null; fecha?: string | null; folio?: string | null; productos?: Producto[]; cerrada?: boolean;
  descartada?: boolean; canal?: string | null; motivo?: string | null; observaciones?: string | null; estatus?: string | null; estatus_salida?: string | null;
  es_demo?: boolean; rol?: string | null; activo?: boolean;
}
interface Respuesta { total: number; pagina: number; porPagina: number; orden: string; dir: "asc" | "desc"; filas: Fila[] }

type FiltroDe = { clave: string; titulo: string; todos: string; valores?: [string, string][]; mostrar?: (v: string) => string };
interface Vista { titulo: string; buscar: string; fecha?: string; filtros: FiltroDe[]; columnas: Columna<Fila>[]; resumen?: (f: Fila) => ReactNode; lado?: (f: Fila) => ReactNode; vacio: string }

const lista = (v: string[] | undefined) => (v?.length ? v.map(frase).join(", ") : "—");
const contacto = (f: Fila) => f.contacto ? titulo(f.contacto) : <span className="text-muted-foreground" title="El contacto no vino en la descarga: se creó antes del periodo o es de una esfera que el token no ve">Sin contacto descargado</span>;
const ESFERA: FiltroDe = { clave: "esfera", titulo: "Esfera", todos: "Todas las esferas", mostrar: titulo };
const EJECUTIVO: FiltroDe = { clave: "ejecutivo", titulo: "Ejecutivo", todos: "Todos los ejecutivos", mostrar: titulo };
const FASE: FiltroDe = { clave: "fase", titulo: "Fase", todos: "Todas las fases", mostrar: frase };
const CATEGORIA: FiltroDe = { clave: "categoria", titulo: "Categoría", todos: "Todas las categorías", mostrar: frase };
const colEsfera: Columna<Fila> = { titulo: "Esfera", orden: "esfera", ver: (f) => titulo(f.esfera), desde: "lg", clase: "max-w-36" };
const colEjecutivo: Columna<Fila> = { titulo: "Ejecutivo", orden: "ejecutivo", ver: (f) => titulo(f.ejecutivo), desde: "md", clase: "max-w-40" };
const estadoDe = (f: Fila) => (f.descartada ? "Descartada" : f.cerrada ? "Cerrada" : "Abierta");

export const productosDe = (p: Producto[] | undefined) =>
  (p ?? []).filter((x) => !x.sku?.startsWith("ENVIO")).map((x) => `${(x.cantidad ?? 1) > 1 ? `${x.cantidad} × ` : ""}${x.producto ?? x.sku ?? ""}`).join("; ");

const VISTAS: Record<string, Vista> = {
  contactos: {
    titulo: "Contactos", buscar: "Nombre o teléfono", fecha: "Alta", vacio: "Ningún contacto coincide",
    filtros: [
      { clave: "tipo", titulo: "Tipo", todos: "Todos los tipos", valores: [["lead", "Lead"], ["oportunidad", "Oportunidad"], ["cliente", "Cliente"]] },
      FASE, CATEGORIA, ESFERA, EJECUTIVO, { clave: "perfil", titulo: "Perfil", todos: "Todos los perfiles", mostrar: frase },
    ],
    lado: (f) => fecha(f.creado_en ?? null),
    resumen: (f) => [f.fase, f.categoria].map(frase).filter((t) => t !== "—").join(", "),
    columnas: [
      { titulo: "Nombre", orden: "nombre", ver: (f) => <Doble arriba={<span className="font-medium">{titulo(f.nombre)}</span>} abajo={telefono(f.telefono ?? null)} /> },
      { titulo: "Tipo", ver: (f) => <EtiquetaTipo tipo={f.es_cliente ? "cliente" : f.es_oportunidad ? "oportunidad" : "lead"} />, desde: "sm" },
      { titulo: "Fase", orden: "fase", ver: (f) => frase(f.fase), desde: "md", clase: "max-w-40" },
      { titulo: "Categoría", orden: "categoria", ver: (f) => frase(f.categoria), desde: "sm", clase: "max-w-44" },
      colEjecutivo, colEsfera,
      { titulo: "Perfil", ver: (f) => frase(f.perfil), desde: "xl", clase: "max-w-36" },
      { titulo: "Alta", orden: "fecha", ver: (f) => fecha(f.creado_en ?? null), desde: "sm", numero: true },
    ],
  },
  cotizaciones: {
    titulo: "Cotizaciones", buscar: "Folio, nombre o teléfono", fecha: "Cotizada", vacio: "Ninguna cotización coincide",
    filtros: [{ clave: "estatus", titulo: "Estado", todos: "Todos los estados", valores: [["abierta", "Abierta"], ["cerrada", "Cerrada"], ["descartada", "Descartada"]] }, FASE, CATEGORIA, ESFERA, EJECUTIVO],
    lado: (f) => fecha(f.fecha ?? null), resumen: (f) => productosDe(f.productos),
    columnas: [
      { titulo: "Folio", orden: "folio", ver: (f) => <Doble arriba={<span className="font-medium">{f.folio ?? "Sin folio"}</span>} abajo={contacto(f)} /> },
      { titulo: "Productos", ver: (f) => <span title={productosDe(f.productos)}>{productosDe(f.productos) || "—"}</span>, desde: "sm", clase: "max-w-64 @6xl/tabla:max-w-80" },
      { titulo: "Fase", orden: "fase", ver: (f) => frase(f.fase), desde: "md", clase: "max-w-40" },
      { titulo: "Estado", ver: (f) => <Badge variant={f.descartada || f.cerrada ? "secondary" : "outline"} className="font-normal">{estadoDe(f)}</Badge>, desde: "md" },
      colEjecutivo, colEsfera,
      { titulo: "Cotizada", orden: "fecha", ver: (f) => fecha(f.fecha ?? null), desde: "sm", numero: true },
    ],
  },
  seguimientos: {
    titulo: "Seguimientos", buscar: "Nombre o teléfono", fecha: "Fecha", vacio: "Ningún seguimiento coincide",
    filtros: [{ clave: "canal", titulo: "Canal", todos: "Todos los canales", mostrar: frase }, ESFERA, EJECUTIVO],
    lado: (f) => fecha(f.fecha ?? null), resumen: (f) => f.observaciones ?? f.motivo ?? "Sin observaciones",
    columnas: [
      { titulo: "Contacto", ver: (f) => <Doble arriba={<span className="font-medium">{contacto(f)}</span>} abajo={telefono(f.telefono ?? null)} /> },
      { titulo: "Canal", ver: (f) => frase(f.canal), desde: "lg", clase: "max-w-40" },
      { titulo: "Observaciones", ver: (f) => <span title={f.observaciones ?? undefined}>{f.observaciones ?? "—"}</span>, desde: "sm", clase: "max-w-64 @5xl/tabla:max-w-80 @6xl/tabla:max-w-md" },
      { titulo: "Motivo", ver: (f) => f.motivo ?? "—", desde: "xl", clase: "max-w-36" },
      { titulo: "Ejecutivo", ver: (f) => <Doble arriba={titulo(f.ejecutivo)} abajo={titulo(f.esfera)} />, desde: "md", clase: "max-w-40" },
      { titulo: "Fecha", orden: "fecha", ver: (f) => fechaHora(f.fecha ?? null), desde: "sm", numero: true },
    ],
  },
  pedidos: {
    titulo: "Pedidos", buscar: "Folio, nombre o teléfono", fecha: "Creado", vacio: "Ningún pedido coincide",
    filtros: [
      { clave: "estatus", titulo: "Estatus", todos: "Todos los estatus", mostrar: frase },
      { clave: "tipo", titulo: "Tipo", todos: "Todos los tipos", valores: [["venta", "Venta"], ["demo", "Demo"]] }, CATEGORIA, ESFERA, EJECUTIVO,
    ],
    lado: (f) => fecha(f.creado_en ?? null), resumen: (f) => `${frase(f.estatus)}, ${lista(f.categorias)}`,
    columnas: [
      { titulo: "Folio", orden: "folio", ver: (f) => <Doble arriba={<span className="font-medium">{f.folio ?? "Sin folio"}</span>} abajo={contacto(f)} /> },
      { titulo: "Categorías", ver: (f) => lista(f.categorias), desde: "sm", clase: "max-w-52" },
      { titulo: "Tipo", ver: (f) => <Badge variant={f.es_demo ? "secondary" : "outline"} className="font-normal">{f.es_demo ? "Demo" : "Venta"}</Badge>, desde: "lg" },
      { titulo: "Estatus", orden: "estatus", ver: (f) => frase(f.estatus), desde: "sm", clase: "max-w-36" },
      { titulo: "Salida", orden: "salida", ver: (f) => frase(f.estatus_salida), desde: "md", clase: "max-w-36" },
      colEjecutivo, colEsfera,
      { titulo: "Creado", orden: "fecha", ver: (f) => fecha(f.creado_en ?? null), desde: "sm", numero: true },
      { titulo: "Aprobado", orden: "aprobado", ver: (f) => fecha(f.aprobado_en ?? null), desde: "xl", numero: true },
    ],
  },
  ejecutivos: {
    titulo: "Ejecutivos", buscar: "Nombre", filtros: [ESFERA], vacio: "Ningún ejecutivo coincide",
    columnas: [
      { titulo: "Nombre", orden: "nombre", ver: (f) => <span className="font-medium">{titulo(f.nombre)}</span> },
      { titulo: "Rol", orden: "rol", ver: (f) => frase(f.rol), desde: "sm" },
      { ...colEsfera, desde: "sm", clase: "max-w-64" },
      { titulo: "Situación", ver: (f) => <Badge variant={f.activo ? "outline" : "secondary"} className="font-normal">{f.activo ? "Activo" : "Inactivo"}</Badge> },
    ],
  },
};

export function Datos() {
  const { camino, consulta } = useRuta();
  const nombre = camino.split("/")[2] ?? "";
  const tabla = Object.hasOwn(VISTAS, nombre) ? nombre : "contactos";
  return <TablaDeDatos key={tabla} tabla={tabla} consulta={consulta} />;
}

function TablaDeDatos({ tabla, consulta }: { tabla: string; consulta: URLSearchParams }) {
  const vista = VISTAS[tabla]!;
  const busqueda = consulta.toString();
  const hoy = useEstado().descargas?.hoy;
  const [opciones, setOpciones] = useState<Record<string, Record<string, string[]>>>({});
  const [r, setR] = useState<Respuesta>();
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [abierto, setAbierto] = useState<Fila>();
  const visto = useUltimo(abierto);

  useEffect(() => {
    api<typeof opciones>("/datos/opciones").then(setOpciones, () => {});
  }, []);

  useEffect(() => {
    const corte = new AbortController();
    setCargando(true);
    setError("");
    api<Respuesta>(`/datos/${tabla}?${busqueda}`, { senal: corte.signal })
      .then(setR)
      .catch((e: unknown) => {
        if (!corte.signal.aborted) setError(mensajeDe(e, "No se pudo leer la tabla."));
      })
      .finally(() => {
        if (!corte.signal.aborted) setCargando(false);
      });
    return () => corte.abort();
  }, [tabla, busqueda]);

  const valor = (clave: string) => consulta.get(clave) ?? "";
  const conFiltros = [...consulta.keys()].some((k) => !["pagina", "orden", "dir"].includes(k));
  const limpiar = () => ir(`/datos/${tabla}`);
  const idContacto = (f: Fila | undefined) => (!f || tabla === "ejecutivos" ? undefined : tabla === "contactos" ? f.id : f.contacto ? f.contacto_id : undefined);
  const lugar = r?.filas.findIndex((f) => f.id === abierto?.id) ?? -1;
  const mover = (pasos: -1 | 1) => {
    if (lugar < 0 || !r) return undefined;
    for (let i = lugar + pasos; r.filas[i]; i += pasos) if (idContacto(r.filas[i])) return () => setAbierto(r.filas[i]);
    return undefined;
  };

  return (
    <Pagina titulo={vista.titulo} fija>
      <Filtros
        buscador={<Buscador valor={valor("texto")} pista={vista.buscar} alCambiar={(t) => ponerConsulta({ texto: t }, true)} />} alLimpiar={limpiar}
        activos={[...vista.filtros.map((f) => f.clave), "desde", "ausentes"].filter(valor).length}
      >
        {vista.filtros.map((f) => (
          <Filtro
            key={f.clave} titulo={f.titulo} todos={f.todos} valor={valor(f.clave)} alElegir={(v) => ponerConsulta({ [f.clave]: v })}
            valores={f.valores ?? (opciones[tabla]?.[f.clave] ?? []).map((v) => [v, f.mostrar?.(v) ?? v])}
          />
        ))}
        {vista.fecha && (
          <>
            {hoy && <FiltroFechas titulo={vista.fecha} desde={valor("desde")} hasta={valor("hasta")} hoy={hoy} alCambiar={(desde, hasta) => ponerConsulta({ desde, hasta })} />}
            <Toggle
              variant="outline" pressed={valor("ausentes") === "si"} onPressedChange={(a) => ponerConsulta({ ausentes: a ? "si" : null })}
              title="Registros que estaban en Limenka y que la última descarga completa ya no trajo" className="border-dashed font-medium aria-pressed:border-solid aria-pressed:text-primary"
            >
              Ya no vienen
            </Toggle>
          </>
        )}
      </Filtros>
      {error && <Aviso tono="error">{error}</Aviso>}
      <Tabla
        nombre={vista.titulo} columnas={vista.columnas} filas={r?.filas} clave={(f) => f.id} abierta={abierto?.id} alAbrir={(f) => (idContacto(f) ? () => setAbierto(f) : undefined)}
        {...(vista.resumen && { resumen: vista.resumen })} {...(vista.lado && { lado: vista.lado })} orden={r && { por: r.orden, dir: r.dir }} alOrdenar={(orden, dir) => ponerConsulta({ orden, dir })}
        cargando={cargando} pagina={busqueda}
        vacio={conFiltros
          ? <Vacio icono={<SearchXIcon />} titulo={vista.vacio} accion={<Button variant="outline" onClick={limpiar}>Quitar filtros</Button>} />
          : <Vacio icono={<DatabaseIcon />} titulo="Todavía no hay datos" accion={<Enlace a="/descargas" className={buttonVariants()}>Ir a Descargas</Enlace>} />}
      />
      {r && <Paginas {...r} alCambiar={(p) => ponerConsulta({ pagina: p > 1 ? String(p) : null })} />}
      <Cajon
        abierto={abierto !== undefined} titulo={titulo(tabla === "contactos" ? visto?.nombre : visto?.contacto)} bajada={telefono(visto?.telefono ?? null)}
        alCerrar={() => setAbierto(undefined)} anterior={mover(-1)} siguiente={mover(1)}
      >
        {visto && <Ficha id={idContacto(visto)!} />}
      </Cajon>
    </Pagina>
  );
}
