import { SearchXIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api, type Razon, type Registro, type Tipo } from "./api";
import { mensajeDe, useEstado } from "./estado";
import { Expediente } from "./Expediente";
import { diaCalendario, diaLargo, frase, numero, telefono, titulo } from "./formato";
import { Aviso, Buscador, Cajon, DescargarCsv, EtiquetaTipo, Filtro, Filtros, Pagina, Paginas, useUltimo, Vacio } from "./piezas";
import { MOTIVOS, TIPOS, TURNOS } from "./reglas-texto";
import { ir, ponerConsulta, useRuta } from "./ruta";
import { Avisos } from "./Seleccion";
import { type Columna, Doble, Tabla } from "./Tabla";

export const VISTAS = { lista: "Lista del día", fila: "En la fila", fuera: "Quedan fuera" } as const;
type NombreVista = keyof typeof VISTAS;

interface Fila {
  clave: string; telefono: string | null; posicion?: number; nombre: string | null; tipo: Tipo; registro: Registro; turno: number | null; razones?: Razon[];
  libre?: string | null;
}

const motivoDe = (f: Fila) => f.razones![0]!;
const CONTACTO: Columna<Fila> = { titulo: "Contacto", ver: (f) => <Doble arriba={<span className="font-medium">{titulo(f.nombre)}</span>} abajo={telefono(f.telefono)} /> };
const COMUNES: Columna<Fila>[] = [
  { titulo: "Tipo", ver: (f) => <EtiquetaTipo tipo={f.tipo} />, desde: "md" },
  { titulo: "Equipo", ver: (f) => <Doble arriba={frase(f.registro.categoria)} abajo={frase(f.registro.fase)} />, desde: "sm", clase: "max-w-44" },
  { titulo: "Atiende", ver: (f) => <Doble arriba={titulo(f.registro.ejecutivo)} abajo={titulo(f.registro.esfera)} />, desde: "md", clase: "max-w-48" },
];
const REGISTRO: Columna<Fila> = { titulo: "Registro", ver: (f) => (f.registro.dia ? diaCalendario(f.registro.dia) : "—"), desde: "lg", numero: true };
const COLUMNAS: Record<NombreVista, Columna<Fila>[]> = {
  lista: [CONTACTO, ...COMUNES, REGISTRO, { titulo: "Lugar", ver: (f) => numero(f.posicion!), desde: "sm", numero: true }],
  fila: [CONTACTO, ...COMUNES, REGISTRO, { titulo: "Turno", ver: (f) => f.turno, desde: "sm", numero: true }],
  fuera: [
    CONTACTO,
    { titulo: "Motivo", ver: (f) => <Doble arriba={MOTIVOS[motivoDe(f).motivo]} abajo={motivoDe(f).nota ? `“${motivoDe(f).nota}”` : motivoDe(f).detalle} />, desde: "sm", clase: "max-w-64 @6xl/tabla:max-w-96" },
    ...COMUNES.map((c) => (c.titulo === "Equipo" ? { ...c, desde: "lg" as const } : c)),
    { titulo: "Puede entrar", ver: (f) => (f.libre ? diaCalendario(f.libre) : "—"), desde: "lg", numero: true },
  ],
};

export function Telefonos({ vista }: { vista: NombreVista }) {
  const estado = useEstado().seleccion!;
  const { consulta } = useRuta();
  const busqueda = consulta.toString();
  const [esferas, setEsferas] = useState<string[]>([]);
  const [r, setR] = useState<{ total: number; pagina: number; porPagina: number; filas: Fila[] }>();
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [abierto, setAbierto] = useState<Fila>();
  const [version, setVersion] = useState(0);
  const visto = useUltimo(abierto);

  useEffect(() => {
    api<{ esferas: string[] }>("/seleccion/opciones").then((o) => setEsferas(o.esferas), () => {});
  }, []);
  useEffect(() => {
    const corte = new AbortController();
    setCargando(true);
    setError("");
    api<typeof r>(`/seleccion/telefonos/${vista}?${busqueda}`, { senal: corte.signal })
      .then(setR)
      .catch((e: unknown) => {
        if (!corte.signal.aborted) setError(mensajeDe(e, "No se pudo leer la tabla."));
      })
      .finally(() => {
        if (!corte.signal.aborted) setCargando(false);
      });
    return () => corte.abort();
  }, [vista, busqueda, estado.calculo?.id, version]);

  const valor = (clave: string) => consulta.get(clave) ?? "";
  const filtro = (clave: string, nombre: string, todos: string, valores: [string, string][]) => (
    <Filtro titulo={nombre} todos={todos} valor={valor(clave)} valores={valores} alElegir={(v) => ponerConsulta({ [clave]: v })} />
  );
  const conFiltros = [...consulta.keys()].some((k) => k !== "pagina");
  const limpiar = () => ir(`/seleccion/${vista}`);
  const lugar = r?.filas.findIndex((f) => f.clave === abierto?.clave) ?? -1;
  const mover = (pasos: number) => {
    const otra = lugar < 0 ? undefined : r?.filas[lugar + pasos];
    return otra && (() => setAbierto(otra));
  };

  return (
    <Pagina titulo={VISTAS[vista]} fija>
      <Avisos />
      {vista === "lista" && estado.lista && <p className="text-sm text-muted-foreground max-md:hidden">Los que siguen para el {diaLargo(estado.lista.dia)}, en el orden en que recibirían el mensaje.</p>}
      <Filtros
        buscador={<Buscador valor={valor("texto")} pista="Nombre o teléfono" alCambiar={(t) => ponerConsulta({ texto: t }, true)} />} activos={["motivo", "turno", "tipo", "familia", "esfera"].filter(valor).length} alLimpiar={limpiar}
        extra={<DescargarCsv ruta={`/seleccion/telefonos/${vista}?${busqueda ? `${busqueda}&` : ""}formato=csv`} />}
      >
        {vista === "fuera"
          ? filtro("motivo", "Motivo", "Todos los motivos", Object.entries(MOTIVOS))
          : filtro("turno", "Turno", "Todos los turnos", Object.entries(TURNOS).filter(([t]) => Number(t) < 7 || estado.calculo?.resumen.turnos[t]).map(([t, n]) => [t, `${t}. ${n}`]))}
        {filtro("tipo", "Tipo", "Todos los tipos", Object.entries(TIPOS))}
        {filtro("familia", "Equipo", "Todos los equipos", estado.familias.map((f) => [f, f]))}
        {filtro("esfera", "Esfera", "Todas las esferas", esferas.map((e) => [e, titulo(e)]))}
      </Filtros>
      {error && <Aviso tono="error">{error}</Aviso>}
      <Tabla
        nombre={VISTAS[vista]} columnas={COLUMNAS[vista]} filas={r?.filas} clave={(f) => f.clave} abierta={abierto?.clave} alAbrir={(f) => () => setAbierto(f)}
        resumen={(f) => (vista === "fuera" ? MOTIVOS[motivoDe(f).motivo] : `${TIPOS[f.tipo]}, ${frase(f.registro.categoria)}`)}
        lado={(f) => (vista === "lista" ? numero(f.posicion!) : vista === "fila" ? `Turno ${f.turno}` : f.libre ? diaCalendario(f.libre) : null)}
        cargando={cargando} pagina={busqueda}
        vacio={<Vacio icono={<SearchXIcon />} titulo="Ningún teléfono coincide" accion={conFiltros && <Button variant="outline" onClick={limpiar}>Quitar filtros</Button>} />}
      />
      {r && <Paginas {...r} alCambiar={(p) => ponerConsulta({ pagina: p > 1 ? String(p) : null })} />}
      <Cajon
        abierto={abierto !== undefined} titulo={titulo(visto?.nombre)} bajada={telefono(visto?.telefono ?? null)} alCerrar={() => setAbierto(undefined)}
        anterior={mover(-1)} siguiente={mover(1)}
      >
        {visto && <Expediente clave={visto.clave} alCambiar={() => setVersion((v) => v + 1)} />}
      </Cajon>
    </Pagina>
  );
}
