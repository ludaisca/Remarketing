import { type FormEvent, useCallback, useEffect, useState } from "react";
import { api, type Decision, ErrorApi } from "./api";
import { Expediente } from "./Expediente";
import { diaCalendario, telefono, titulo } from "./formato";
import { MOTIVOS } from "./reglas-texto";

type Origen = "lista" | "fila" | "fuera";
interface Resumen { id: number; origen: Origen; dia: string; casos: number; revisados: number; mal: number }
interface Caso { posicion: number; clave: string; nombre: string | null; decision: Decision; veredicto: "bien" | "mal" | null; comentario: string | null }
interface Detalle { id: number; origen: Origen; dia: string; casos: Caso[] }

const ORIGEN: Record<Origen, string> = { lista: "La lista del día", fila: "Toda la fila", fuera: "Los que quedan fuera" };
const mensaje = (e: unknown) => (e instanceof ErrorApi ? e.message : "Algo salió mal. Inténtalo de nuevo.");

export function Revision({ hayLista }: { hayLista: boolean }) {
  const [todas, setTodas] = useState<Resumen[]>();
  const [abierta, setAbierta] = useState<number>();
  const [error, setError] = useState("");
  const [creando, setCreando] = useState(false);

  const leer = useCallback(async () => {
    try {
      setTodas((await api<{ revisiones: Resumen[] }>("/seleccion/revisiones")).revisiones);
    } catch (e) {
      setError(mensaje(e));
    }
  }, []);
  useEffect(() => void leer(), [leer]);

  async function crear(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const origen = new FormData(e.currentTarget).get("origen");
    setCreando(true);
    setError("");
    try {
      const { id } = await api<{ id: number }>("/seleccion/revisiones", { metodo: "POST", cuerpo: { origen } });
      await leer();
      setAbierta(id);
    } catch (x) {
      setError(mensaje(x));
    } finally {
      setCreando(false);
    }
  }

  if (abierta !== undefined) return <Casos id={abierta} alSalir={() => { setAbierta(undefined); void leer(); }} />;
  if (!todas) return error ? <p className="aviso error" role="alert">{error}</p> : <p className="cargando">Cargando…</p>;

  return (
    <div className="mitades">
      <section aria-labelledby="t-nueva">
        <h1 id="t-nueva">Revisión a mano</h1>
        <p>Antes de activar los envíos hay que revisar 100 casos al azar. Por cada uno ves la decisión, su motivo y todo lo que Limenka sabe de ese teléfono.</p>
        <form className="ajustes" onSubmit={(e) => void crear(e)}>
          <fieldset>
            <legend>De dónde salen los 100 casos</legend>
            {(Object.entries(ORIGEN) as [Origen, string][]).map(([k, t]) => (
              <label key={k} className="casilla"><input type="radio" name="origen" value={k} defaultChecked={k === "lista"} /><span>{t}</span></label>
            ))}
          </fieldset>
          {error && <p className="aviso error" role="alert">{error}</p>}
          <div className="acciones"><button className="boton principal" disabled={!hayLista || creando}>{creando ? "Sacando casos…" : "Sacar 100 casos"}</button></div>
          {!hayLista && <p className="suave">Primero tiene que haber una lista calculada.</p>}
        </form>
      </section>
      <section aria-labelledby="t-hechas">
        <h2 id="t-hechas">Revisiones</h2>
        {todas.length === 0 ? <p className="suave">Ninguna todavía.</p> : (
          <div className="rollo">
            <table className="tabla compacta">
              <thead><tr><th>Fecha</th><th>Casos</th><th className="num">Revisados</th><th className="num">Mal</th><th /></tr></thead>
              <tbody>
                {todas.map((r) => (
                  <tr key={r.id}>
                    <td className="fija">{diaCalendario(r.dia)}</td>
                    <td>{ORIGEN[r.origen]}</td>
                    <td className="num">{r.revisados} de {r.casos}</td>
                    <td className="num">{r.mal}</td>
                    <td><button className="enlace" onClick={() => setAbierta(r.id)}>{r.revisados < r.casos ? "Continuar" : "Ver"}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Casos({ id, alSalir }: { id: number; alSalir: () => void }) {
  const [d, setD] = useState<Detalle>();
  const [n, setN] = useState(0);
  const [soloMal, setSoloMal] = useState(false);
  const [error, setError] = useState("");
  const [comentario, setComentario] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api<Detalle>(`/seleccion/revisiones/${id}`).then((r) => {
      setD(r);
      const falta = r.casos.findIndex((c) => !c.veredicto);
      setN(falta < 0 ? 0 : falta);
      setSoloMal(falta < 0);
    }, (e: unknown) => setError(mensaje(e)));
  }, [id]);
  const caso = d?.casos[n];
  useEffect(() => setComentario(caso?.comentario ?? ""), [caso?.posicion, caso?.comentario]);

  if (!d || !caso) return error ? <p className="aviso error" role="alert">{error}</p> : <p className="cargando">Cargando…</p>;
  const revisados = d.casos.filter((c) => c.veredicto).length;
  const malos = d.casos.filter((c) => c.veredicto === "mal");

  async function calificar(veredicto: "bien" | "mal") {
    setGuardando(true);
    setError("");
    try {
      await api(`/seleccion/revisiones/${id}/casos/${caso!.posicion}`, { metodo: "PUT", cuerpo: { veredicto, comentario: comentario || null } });
      const casos = d!.casos.map((c) => (c.posicion === caso!.posicion ? { ...c, veredicto, comentario: comentario.trim() || null } : c));
      setD({ ...d!, casos });
      const siguiente = [...casos.slice(n + 1), ...casos.slice(0, n)].find((c) => !c.veredicto);
      if (siguiente) {
        setN(casos.indexOf(siguiente));
        scrollTo({ top: 0 });
      } else setSoloMal(true);
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="revision">
      <div className="encabezado">
        <h1>{soloMal ? "Resultado de la revisión" : `Caso ${n + 1} de ${d.casos.length}`}</h1>
        <button className="boton callado" onClick={alSalir}>Volver a revisiones</button>
      </div>
      <div className="avance">
        <div className="avance-texto"><strong>{revisados} revisados</strong><span>{malos.length} mal</span></div>
        <progress max={d.casos.length} value={revisados} aria-label="Casos revisados" />
      </div>
      {error && <p className="aviso error" role="alert">{error}</p>}
      {soloMal ? (
        <>
          <p>{malos.length === 0 ? `Los ${revisados} casos revisados están bien.` : `${malos.length} de ${revisados} casos están mal. Con estos comentarios se corrigen las reglas.`}</p>
          <ul className="renglones">
            {malos.map((c) => (
              <li key={c.posicion}>
                <p><button className="enlace" onClick={() => { setN(d.casos.indexOf(c)); setSoloMal(false); }}>{titulo(c.nombre)}</button> <span className="suave">{telefono(c.clave.startsWith("c:") ? null : c.clave)}, {c.decision.turno ? "entraba a la fila" : MOTIVOS[c.decision.razones[0]!.motivo].toLowerCase()}</span></p>
                <p>{c.comentario ?? "Sin comentario"}</p>
              </li>
            ))}
          </ul>
          <div className="acciones"><button className="boton" onClick={() => { setN(0); setSoloMal(false); }}>Ver los casos</button></div>
        </>
      ) : (
        <div className="caso">
          <div>
            <h2>{titulo(caso.nombre)}</h2>
            <Expediente clave={caso.clave} />
          </div>
          <form className="veredicto" onSubmit={(e) => e.preventDefault()}>
            <h2>¿La decisión es correcta?</h2>
            <label className="campo"><span>Comentario (opcional)</span>
              <textarea rows={3} maxLength={1000} value={comentario} onChange={(e) => setComentario(e.target.value)} />
            </label>
            <div className="par">
              <button type="button" className="boton" aria-pressed={caso.veredicto === "bien"} disabled={guardando} onClick={() => void calificar("bien")}>Está bien</button>
              <button type="button" className="boton" aria-pressed={caso.veredicto === "mal"} disabled={guardando} onClick={() => void calificar("mal")}>Está mal</button>
            </div>
            <div className="acciones">
              <button type="button" className="boton callado" disabled={n === 0} onClick={() => setN(n - 1)}>Anterior</button>
              <button type="button" className="boton callado" disabled={n === d.casos.length - 1} onClick={() => setN(n + 1)}>Saltar</button>
              {revisados > 0 && <button type="button" className="boton callado" onClick={() => setSoloMal(true)}>Ver resultado</button>}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
