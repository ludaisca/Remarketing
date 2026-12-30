import { type FormEvent, useState } from "react";
import { type Ajustes, api, type EstadoSeleccion, ErrorApi } from "./api";

const RESPETAR: [string, string][] = [["", "Siempre"], ["24", "Por 24 meses"], ["12", "Por 12 meses"], ["6", "Por 6 meses"], ["0", "No tomarlo en cuenta"]];
const ANTIGUOS: [string, string][] = [["", "En su turno, como la metodología"], ["12", "Al final, si tienen más de 12 meses"], ["24", "Al final, si tienen más de 24 meses"], ["36", "Al final, si tienen más de 36 meses"]];
const aTexto = (n: number | null) => (n === null ? "" : String(n));
const aNumero = (t: FormDataEntryValue | null) => (t === null || t === "" ? null : Number(t));

export function Reglas({ estado, alGuardar }: { estado: EstadoSeleccion; alGuardar: () => Promise<void> }) {
  const a = estado.ajustes;
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [listo, setListo] = useState(false);

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setGuardando(true);
    setError("");
    setListo(false);
    try {
      const cuerpo: Ajustes = {
        por_dia: Number(d.get("por_dia")), meses_ya_compro: aNumero(d.get("ya_compro")), meses_no_interesa: aNumero(d.get("no_interesa")),
        meses_lead_viejo: aNumero(d.get("lead_viejo")), enfoque: d.getAll("enfoque").map(String),
      };
      await api("/seleccion/ajustes", { metodo: "PUT", cuerpo });
      await alGuardar();
      setListo(true);
    } catch (x) {
      setError(x instanceof ErrorApi ? x.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  }

  const elegir = (nombre: string, etiqueta: string, valor: number | null, valores: [string, string][]) => {
    const v = aTexto(valor);
    return (
      <label className="campo">
        <span>{etiqueta}</span>
        <select name={nombre} defaultValue={v}>
          {!valores.some(([x]) => x === v) && <option value={v}>{v} meses</option>}
          {valores.map(([x, t]) => <option key={x} value={x}>{t}</option>)}
        </select>
      </label>
    );
  };

  return (
    <div className="mitades">
      <section aria-labelledby="t-ajustes">
        <h1 id="t-ajustes">Lo que puedes cambiar</h1>
        <form className="ajustes" onSubmit={(e) => void guardar(e)} onChange={() => setListo(false)}>
          <label className="campo">
            <span>Teléfonos por día hábil</span>
            <input name="por_dia" type="number" min={50} max={5000} required defaultValue={a.por_dia} />
          </label>
          {elegir("ya_compro", "Excluir a quien dijo que ya compró", a.meses_ya_compro, RESPETAR)}
          {elegir("no_interesa", "Excluir a quien dijo que no le interesa", a.meses_no_interesa, RESPETAR)}
          <p className="suave">En los dos casos, quien volvió a cotizar o a registrarse después sí entra.</p>
          {elegir("lead_viejo", "Leads antiguos", a.meses_lead_viejo, ANTIGUOS)}
          <p className="suave">Si los leads antiguos van al final, las oportunidades de prioridad 2 (colposcopio, electrocirugía, monitor y electrocardiógrafo) salen antes que ellos.</p>
          <fieldset>
            <legend>Equipos que salen primero</legend>
            <div className="opciones">
              {estado.familias.map((f) => (
                <label key={f} className="casilla"><input type="checkbox" name="enfoque" value={f} defaultChecked={a.enfoque.includes(f)} /><span>{f}</span></label>
              ))}
            </div>
            <p className="suave">Cambia el orden, no el total del día. Las demás reglas se respetan igual.</p>
          </fieldset>
          {error && <p className="aviso error" role="alert">{error}</p>}
          <div className="acciones">
            <button className="boton principal" disabled={guardando}>{guardando ? "Guardando…" : "Guardar y recalcular"}</button>
            {listo && <span className="estado bien" role="status">Guardado</span>}
          </div>
        </form>
      </section>

      <section aria-labelledby="t-fijas" className="fijas">
        <h2 id="t-fijas">Reglas fijas de la metodología</h2>
        <h3>Teléfono</h3>
        <ul>
          <li>Es la única llave: junta los registros de todas las esferas. El nombre no se usa.</li>
          <li>Se quita 52 o 521 y quedan 10 dígitos. Si el principal no sirve, se usa el alterno.</li>
          <li>Quedan fuera los que no existen y los inventados, como 5555555555 o 5512345678.</li>
        </ul>
        <h3>Espera sin seguimiento de una persona</h3>
        <ul>
          <li>Leads y oportunidades, 30 días. Clientes, 90 días.</li>
          <li>Una plantilla del ejecutivo detiene 15 días.</li>
          <li>Un registro o una cotización nueva detiene 30 días. Si es cliente y nunca tuvo seguimiento, 90.</li>
          <li>Los avisos automáticos de Limenka no cuentan, aunque digan “Seguimiento automático”.</li>
        </ul>
        <h3>Exclusiones</h3>
        <ul>
          <li>Pidió no ser contactado, respondió BAJA o bloqueó al ejecutivo: para siempre.</li>
          <li>No es del ramo, según su perfil o una nota. Quien cotizó después sí entra.</li>
          <li>Lead en fase Inactivo.</li>
          <li>Pedido o demo en curso, y compras o demos de los últimos 90 días.</li>
          <li>Equipo que no está en el plan.</li>
        </ul>
        <h3>Orden</h3>
        <ul>
          <li>Oportunidades, clientes y leads de prioridad 1; después, lo mismo en prioridad 2.</li>
          <li>Dentro de cada grupo, primero lo más reciente. Los montos cotizados no se usan.</li>
        </ul>
      </section>
    </div>
  );
}
