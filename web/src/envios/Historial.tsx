import { SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Tipo } from "../api";
import { useLectura } from "../estado";
import { FiltroFechas } from "../fechas";
import { diaDe, fechaHora, frase, telefono, titulo } from "../formato";
import { Aviso, Buscador, DescargarCsv, Estado, Filtro, Filtros, Pagina, Paginas, Vacio } from "../piezas";
import { ir, ponerConsulta, useRuta } from "../ruta";
import { type Columna, Doble, Tabla } from "../Tabla";
import { type Mensajes, RESULTADO } from "./comun";

interface Fila {
  id: number; numero_id: string; creado_en: string; hay_chat: boolean; telefono: string; nombre: string | null; tipo: Tipo; familia: string | null; fase: string | null; esfera: string | null; ejecutivo: string | null;
  numero: string; mensaje: string; estado: string; error: string | null; respondio: boolean; interesado: boolean; cotizo: boolean; compro: boolean; baja: boolean;
}
const RESULTADOS: [string, string][] = [["entregado", "Se entregó"], ["leido", "Lo leyó"], ["respondio", "Respondió"], ["interesado", "Está interesado"], ["cotizo", "Cotizó en 30 días"], ["compro", "Compró en 60 días"], ["baja", "Pidió la baja"], ["fallido", "No se entregó"], ["incierto", "Sin confirmar"]];

const LLEGO_A: [keyof Fila, string][] = [["compro", "Compró"], ["cotizo", "Cotizó"], ["interesado", "Está interesado"], ["respondio", "Respondió"]];
/** Lo más lejos que llegó, y si pidió la baja: a esa persona ya no se le escribe. */
const resultado = (f: Fila) => {
  const logro = LLEGO_A.find(([k]) => f[k])?.[1];
  if (f.baja) return <span className="inline-flex flex-wrap gap-1">{logro !== "Respondió" && logro && <Estado tono="bien">{logro}</Estado>}<Estado tono="mal">Pidió la baja</Estado></span>;
  return logro ? <Estado tono="bien">{logro}</Estado> : <Estado tono={RESULTADO[f.estado]?.[1] ?? "nada"}>{RESULTADO[f.estado]?.[0] ?? f.estado}</Estado>;
};
const COLUMNAS: Columna<Fila>[] = [
  { titulo: "Persona", ver: (f) => <Doble arriba={<span className="font-medium">{titulo(f.nombre)}</span>} abajo={telefono(f.telefono)} /> },
  { titulo: "Resultado", ver: (f) => <div className="grid gap-0.5"><span>{resultado(f)}</span>{f.error && <span className="truncate text-xs text-muted-foreground" title={f.error}>{f.error}</span>}</div>, clase: "max-w-64", desde: "sm" },
  { titulo: "Equipo", ver: (f) => <Doble arriba={frase(f.familia)} abajo={frase(f.fase)} />, desde: "md", clase: "max-w-44" },
  { titulo: "Salió de", ver: (f) => <Doble arriba={f.numero} abajo={<span className="font-mono">{f.mensaje}</span>} />, desde: "lg", clase: "max-w-52" },
  { titulo: "Fecha", ver: (f) => fechaHora(f.creado_en), desde: "sm", numero: true },
];

export function Historial() {
  const { consulta } = useRuta();
  const busqueda = consulta.toString();
  const { datos: r, error, cargando } = useLectura<{ total: number; pagina: number; porPagina: number; filas: Fila[] }>(`/envios/historial?${busqueda}`);
  const m = useLectura<Mensajes>("/envios/mensajes").datos;
  const valor = (k: string) => consulta.get(k) ?? "";
  const filtro = (k: string, nombre: string, todos: string, valores: [string, string][]) => <Filtro titulo={nombre} todos={todos} valor={valor(k)} valores={valores} alElegir={(v) => ponerConsulta({ [k]: v })} />;
  const conFiltros = [...consulta.keys()].some((k) => k !== "pagina");
  const limpiar = () => ir("/envios/historial");
  return (
    <Pagina titulo="Historial" fija>
      <Filtros
        buscador={<Buscador valor={valor("texto")} pista="Nombre o teléfono" alCambiar={(t) => ponerConsulta({ texto: t }, true)} />} activos={["resultado", "numero", "mensaje"].filter(valor).length + (valor("desde") || valor("hasta") ? 1 : 0)} alLimpiar={limpiar}
        extra={<DescargarCsv ruta={`/envios/historial/exportar?${busqueda}`} />}
      >
        {filtro("resultado", "Resultado", "Todos los resultados", RESULTADOS)}
        <FiltroFechas titulo="Día" desde={valor("desde")} hasta={valor("hasta")} hoy={diaDe(Date.now())} alCambiar={(desde, hasta) => ponerConsulta({ desde, hasta })} />
        {(m?.numeros.length ?? 0) > 1 && filtro("numero", "Número", "Todos los números", m!.numeros.map((n) => [n.id, n.nombre]))}
        {(m?.mensajes.length ?? 0) > 1 && filtro("mensaje", "Mensaje", "Todos los mensajes", m!.mensajes.map((x) => [x.clave, x.plantilla]))}
      </Filtros>
      {error && <Aviso tono="error">{error}</Aviso>}
      <Tabla
        nombre="Historial de envíos" columnas={COLUMNAS} filas={r?.filas} clave={(f) => String(f.id)} alAbrir={(f) => (f.hay_chat ? () => ir(`/chats/${f.numero_id}/${f.telefono}`) : undefined)}
        resumen={(f) => resultado(f)} lado={(f) => fechaHora(f.creado_en)} cargando={cargando} pagina={busqueda}
        vacio={conFiltros
          ? <Vacio icono={<SendIcon />} titulo="Ningún envío coincide" accion={<Button variant="outline" onClick={limpiar}>Quitar filtros</Button>} />
          : <Vacio icono={<SendIcon />} titulo="Todavía no se ha enviado nada">Aquí queda cada mensaje con su resultado.</Vacio>}
      />
      {r && <Paginas {...r} alCambiar={(p) => ponerConsulta({ pagina: p > 1 ? String(p) : null })} />}
    </Pagina>
  );
}
