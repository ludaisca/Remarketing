import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { api, type EstadoSeleccion, ErrorApi, type Razon, type Registro, type Tipo } from "./api";
import { Enlace } from "./App";
import { Expediente } from "./Expediente";
import { diaCalendario, fechaHora, frase, numero, sumarDias, telefono, titulo } from "./formato";
import { Buscador, Cajon, Paginas } from "./piezas";
import { Reglas } from "./Reglas";
import { GRUPOS, MOTIVOS, TIPOS, TURNOS } from "./reglas-texto";
import { Revision } from "./Revision";
import { ir, useRuta } from "./ruta";

const MENSAJES_DEL_PLAN = 65_000;
const PESTANAS = { "": "Resumen", lista: "Lista del día", fila: "En la fila", fuera: "Fuera", revision: "Revisión", reglas: "Reglas" } as const;
type Pestana = keyof typeof PESTANAS;

export function Seleccion() {
  const { camino } = useRuta();
  const parte = camino.split("/")[2] ?? "";
  const pestana: Pestana = Object.hasOwn(PESTANAS, parte) ? (parte as Pestana) : "";
  const [estado, setEstado] = useState<EstadoSeleccion>();
  const [error, setError] = useState("");

  const refrescar = useCallback(async () => {
    try {
      setEstado(await api("/seleccion"));
      setError("");
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : "No se pudo leer la selección.");
    }
  }, []);

  const intento = estado?.ultimoIntento;
  const calculando = intento?.estado === "pendiente" || intento?.estado === "en_curso";
  useEffect(() => {
    let vigente = true;
    let reloj: ReturnType<typeof setTimeout>;
    const vuelta = async () => {
      if (!document.hidden) await refrescar();
      if (vigente) reloj = setTimeout(() => void vuelta(), calculando ? 2000 : 30_000);
    };
    void vuelta();
    return () => {
      vigente = false;
      clearTimeout(reloj);
    };
  }, [calculando, refrescar]);

  if (!estado) return error ? <p className="aviso error" role="alert">{error}</p> : <p className="cargando">Cargando…</p>;
  const enTabla = pestana === "lista" || pestana === "fila" || pestana === "fuera";

  return (
    <div className={enTabla ? "datos" : "seleccion"}>
      <nav className="pestanas" aria-label="Selección" ref={(e) => e?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" })}>
        {(Object.entries(PESTANAS) as [Pestana, string][]).map(([k, t]) => <Enlace key={k} a={`/seleccion${k ? `/${k}` : ""}`} actual={k === pestana}>{t}</Enlace>)}
      </nav>
      {error && <p className="aviso error" role="alert">{error}</p>}
      <Calculo estado={estado} />
      {pestana === "reglas" ? <Reglas estado={estado} alGuardar={refrescar} />
      : pestana === "revision" ? <Revision hayLista={estado.calculo !== null} />
      : !estado.calculo ? (!calculando && <p className="vacio">Todavía no hay una lista. <Enlace a="/">Descarga los datos de Limenka</Enlace> y se calcula sola al terminar.</p>)
      : enTabla ? <Telefonos key={pestana} vista={pestana} estado={estado} />
      : <Resumen estado={estado} alCalcular={refrescar} />}
    </div>
  );
}

/** Avance del cálculo vivo y avisos sobre los datos con que se hizo el último. */
function Calculo({ estado }: { estado: EstadoSeleccion }) {
  const { ultimoIntento: i, calculo: c, hoy } = estado;
  if (i?.estado === "en_curso") {
    return (
      <div className="avance" role="status">
        <div className="avance-texto"><strong>Aplicando las reglas</strong><span>{i.avance}%</span></div>
        <progress max={100} value={i.avance} aria-label="Avance del cálculo" />
      </div>
    );
  }
  if (i?.estado === "pendiente") {
    return (
      <p className="aviso ojo" role="status">
        {estado.descargando ? "Las reglas se aplicarán cuando termine la descarga en curso." : "El cálculo empieza en unos segundos."}
        {estado.descargando && c && " Mientras tanto ves el resultado anterior."}
      </p>
    );
  }
  const avisos: string[] = [];
  if (i?.estado === "fallido") avisos.push(i.error ?? "El último cálculo falló.");
  if (c && (!c.notas_desde || c.notas_desde > sumarDias(c.dia, -90))) {
    avisos.push("Faltan seguimientos de los últimos 90 días. Sin ellos la lista puede incluir a personas que un ejecutivo ya está atendiendo.");
  } else if (c && c.notas_desde! > "2022-10-31") {
    avisos.push(`Los seguimientos están descargados desde el ${diaCalendario(c.notas_desde!)}. Quien pidió no ser contactado antes de esa fecha todavía no se detecta.`);
  }
  if (c?.datos_hasta && c.datos_hasta < sumarDias(hoy, -1)) avisos.push(`Los datos llegan al ${diaCalendario(c.datos_hasta)}. Haz una descarga antes de usar la lista.`);
  return avisos.map((a) => <p key={a} className="aviso ojo">{a}</p>);
}

function Resumen({ estado, alCalcular }: { estado: EstadoSeleccion; alCalcular: () => Promise<void> }) {
  const [error, setError] = useState("");
  const c = estado.calculo!;
  const r = c.resumen;
  const porDia = c.ajustes.por_dia;
  const ocupado = estado.ultimoIntento?.estado === "pendiente" || estado.ultimoIntento?.estado === "en_curso";
  const fuera = Object.values(r.motivos).reduce((a, n) => a + n, 0);

  async function calcular() {
    setError("");
    try {
      await api("/seleccion/calcular", { metodo: "POST" });
      await alCalcular();
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : "No se pudo calcular.");
    }
  }

  let antes = 0;
  const grupos = [
    ...(r.adelantados ? [{ clave: "adelantados", turno: 0, nombre: `Equipos adelantados: ${c.ajustes.enfoque.join(", ")}`, n: r.adelantados }] : []),
    ...Object.entries(r.turnos).map(([t, n]) => ({ clave: t, turno: Number(t), nombre: TURNOS[Number(t)]!, n })).sort((a, b) => a.turno - b.turno),
  ].map((g) => {
    const desde = antes;
    antes += g.n;
    return { ...g, primero: Math.floor(desde / porDia) + 1, ultimo: Math.ceil(antes / porDia), desde };
  });
  const limite = grupos.filter((g) => g.desde < MENSAJES_DEL_PLAN).at(-1);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>A quién se le escribiría</h1>
          <p className="suave">Calculado el {fechaHora(c.terminado_en)}. Es una simulación: esta app todavía no envía mensajes.</p>
        </div>
        <button className="boton" disabled={ocupado} onClick={() => void calcular()}>Volver a calcular</button>
      </div>
      {error && <p className="aviso error" role="alert">{error}</p>}
      <dl className="totales">
        <div><dt>Contactos descargados</dt><dd>{numero(r.contactos)}</dd></div>
        <div><dt>Después de juntar repetidos</dt><dd>{numero(r.enFila + fuera)}</dd></div>
        <div><dt>Quedan fuera</dt><dd><Enlace a="/seleccion/fuera">{numero(fuera)}</Enlace></dd></div>
        <div><dt>En la fila</dt><dd><Enlace a="/seleccion/fila">{numero(r.enFila)}</Enlace></dd></div>
        {estado.lista && <div><dt>Lista del {diaCalendario(estado.lista.dia)}</dt><dd><Enlace a="/seleccion/lista">{numero(estado.lista.total)}</Enlace></dd></div>}
      </dl>

      <div className="mitades">
        <section aria-labelledby="t-orden">
          <h2 id="t-orden">En qué orden saldrían</h2>
          <div className="rollo">
            <table className="tabla compacta">
              <thead><tr><th>Turno</th><th>Grupo</th><th className="num">Teléfonos</th><th className="num">Días hábiles</th></tr></thead>
              <tbody>
                {grupos.map((g) => (
                  <tr key={g.clave}>
                    <td>{g.turno || "Primero"}</td>
                    <td>{g.turno ? <Enlace a={`/seleccion/fila?turno=${g.turno}`}>{g.nombre}</Enlace> : g.nombre}</td>
                    <td className="num">{numero(g.n)}</td>
                    <td className="num">{g.primero === g.ultimo ? g.primero : `${g.primero} a ${g.ultimo}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="suave">
            A {numero(porDia)} por día hábil. {r.enFila > MENSAJES_DEL_PLAN && limite && `Los ${numero(MENSAJES_DEL_PLAN)} mensajes del plan alcanzan hasta: ${limite.nombre.toLowerCase()}.`}
          </p>
        </section>
        <section aria-labelledby="t-fuera">
          <h2 id="t-fuera">Por qué quedan fuera</h2>
          <div className="rollo">
            <table className="tabla compacta">
              <thead><tr><th>Motivo principal</th><th className="num">Teléfonos</th></tr></thead>
              {GRUPOS.filter((g) => g.motivos.some((m) => r.motivos[m])).map((g) => (
                <tbody key={g.titulo}>
                  <tr className="grupo"><th scope="rowgroup">{g.titulo}</th><td className="num">{numero(g.motivos.reduce((a, m) => a + (r.motivos[m] ?? 0), 0))}</td></tr>
                  {g.motivos.length > 1 && g.motivos.filter((m) => r.motivos[m]).map((m) => (
                    <tr key={m}><td><Enlace a={`/seleccion/fuera?motivo=${m}`}>{MOTIVOS[m]}</Enlace></td><td className="num">{numero(r.motivos[m]!)}</td></tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

interface Fila {
  clave: string; telefono: string | null; posicion?: number; nombre: string | null; tipo: Tipo; registro: Registro; turno: number | null; razones?: Razon[];
  libre?: string | null;
}
interface Columna { titulo: string; ver: (f: Fila) => ReactNode; clase?: string }

const NOMBRE: Columna = { titulo: "Nombre", ver: (f) => titulo(f.nombre), clase: "ancha" };
const COMUNES: Columna[] = [
  { titulo: "Tipo", ver: (f) => TIPOS[f.tipo] },
  { titulo: "Equipo", ver: (f) => frase(f.registro.categoria) },
  { titulo: "Esfera", ver: (f) => titulo(f.registro.esfera) },
  { titulo: "Ejecutivo", ver: (f) => titulo(f.registro.ejecutivo) },
  { titulo: "Fecha del registro", ver: (f) => (f.registro.dia ? diaCalendario(f.registro.dia) : "—"), clase: "fija" },
];
const TELEFONO: Columna = { titulo: "Teléfono", ver: (f) => telefono(f.telefono), clase: "fija" };
const COLUMNAS: Record<"lista" | "fila" | "fuera", Columna[]> = {
  lista: [NOMBRE, { titulo: "Lugar", ver: (f) => numero(f.posicion!), clase: "num" }, TELEFONO, { titulo: "Fase", ver: (f) => frase(f.registro.fase) }, ...COMUNES],
  fila: [NOMBRE, { titulo: "Turno", ver: (f) => f.turno, clase: "num" }, TELEFONO, { titulo: "Fase", ver: (f) => frase(f.registro.fase) }, ...COMUNES],
  fuera: [
    NOMBRE, TELEFONO,
    { titulo: "Motivo", ver: (f) => <><strong>{MOTIVOS[f.razones![0]!.motivo]}</strong>. {f.razones![0]!.nota ? `“${f.razones![0]!.nota}”` : f.razones![0]!.detalle}</>, clase: "texto" },
    { titulo: "Puede entrar", ver: (f) => (f.libre ? diaCalendario(f.libre) : "—"), clase: "fija" },
    ...COMUNES,
  ],
};

function Telefonos({ vista, estado }: { vista: "lista" | "fila" | "fuera"; estado: EstadoSeleccion }) {
  const { consulta } = useRuta();
  const busqueda = consulta.toString();
  const [esferas, setEsferas] = useState<string[]>([]);
  const [r, setR] = useState<{ total: number; pagina: number; porPagina: number; filas: Fila[] }>();
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [abierto, setAbierto] = useState<string>();
  const [nombre, setNombre] = useState("");
  const [version, setVersion] = useState(0);
  const rollo = useRef<HTMLDivElement>(null);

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
        if (!corte.signal.aborted) setError(e instanceof ErrorApi ? e.message : "No se pudo leer la tabla.");
      })
      .finally(() => {
        if (!corte.signal.aborted) setCargando(false);
      });
    return () => corte.abort();
  }, [vista, busqueda, estado.calculo?.id, version]);
  useEffect(() => rollo.current?.scrollTo({ top: 0 }), [busqueda]);

  const poner = (cambios: Record<string, string | null>, reemplazar = false) => {
    const n = new URLSearchParams(busqueda);
    if (!("pagina" in cambios)) n.delete("pagina");
    for (const [k, v] of Object.entries(cambios)) {
      if (v) n.set(k, v);
      else n.delete(k);
    }
    const s = n.toString();
    ir(`/seleccion/${vista}${s ? `?${s}` : ""}`, reemplazar);
  };
  const filtro = (clave: string, nombreFiltro: string, todos: string, valores: [string, string][]) => (
    <label className="campo">
      <span>{nombreFiltro}</span>
      <select value={consulta.get(clave) ?? ""} onChange={(e) => poner({ [clave]: e.target.value })}>
        <option value="">{todos}</option>
        {valores.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
  const conFiltros = [...consulta.keys()].some((k) => k !== "pagina");
  const abrir = (f: Fila) => {
    setNombre(titulo(f.nombre));
    setAbierto(f.clave);
  };

  return (
    <>
      <div className="filtros" role="search">
        <Buscador valor={consulta.get("texto") ?? ""} pista="Nombre o teléfono" alCambiar={(t) => poner({ texto: t }, true)} />
        {vista === "fuera"
          ? filtro("motivo", "Motivo", "Todos", Object.entries(MOTIVOS))
          : filtro("turno", "Turno", "Todos", Object.entries(TURNOS).filter(([t]) => Number(t) < 7 || estado.calculo?.resumen.turnos[t]).map(([t, n]) => [t, `${t}. ${n}`]))}
        {filtro("tipo", "Tipo", "Todos", Object.entries(TIPOS))}
        {filtro("familia", "Equipo", "Todos", estado.familias.map((f) => [f, f]))}
        {filtro("esfera", "Esfera", "Todas", esferas.map((e) => [e, titulo(e)]))}
        {conFiltros && <button className="boton callado" onClick={() => ir(`/seleccion/${vista}`)}>Quitar filtros</button>}
      </div>
      {error && <p className="aviso error" role="alert">{error}</p>}
      <div className="rollo alto" ref={rollo} aria-busy={cargando} tabIndex={0} role="region" aria-label={PESTANAS[vista]}>
        <table className="tabla">
          <thead><tr>{COLUMNAS[vista].map((c) => <th key={c.titulo} className={c.clase === "num" ? "num" : undefined}>{c.titulo}</th>)}</tr></thead>
          <tbody>
            {r?.filas.map((f) => (
              <tr key={f.clave} className="abre" onClick={() => { if (!getSelection()?.toString()) abrir(f); }}>
                {COLUMNAS[vista].map((c, i) => (
                  <td key={c.titulo} className={c.clase}>
                    {i === 0 ? <button className="enlace" onClick={(e) => { e.stopPropagation(); abrir(f); }}>{c.ver(f)}</button> : <div>{c.ver(f)}</div>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {r && r.filas.length === 0 && !cargando && <p className="vacio">Ningún teléfono coincide con estos filtros.</p>}
        {!r && cargando && <p className="cargando">Cargando…</p>}
      </div>
      {r && <Paginas {...r} alCambiar={(p) => poner({ pagina: p > 1 ? String(p) : null })} />}
      {abierto && (
        <Cajon titulo={nombre} alCerrar={() => setAbierto(undefined)}>
          <Expediente clave={abierto} alCambiar={() => setVersion((v) => v + 1)} />
        </Cajon>
      )}
    </>
  );
}
