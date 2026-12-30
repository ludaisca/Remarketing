import { useEffect, useState } from "react";
import { api, type Decision, ErrorApi, type Motivo } from "./api";
import { diaCalendario, frase, numero, telefono, titulo } from "./formato";
import { MOTIVOS, TIPOS, TURNOS } from "./reglas-texto";

interface Detalle {
  clave: string;
  telefono: string | null;
  bloqueo: { activo: boolean; detalle: string } | null;
  decision: Decision;
  contactos: {
    id: string; nombre: string | null; telefono: string | null; telefono_alterno: string | null; es_cliente: boolean; fase: string | null; categoria: string | null;
    perfil: string | null; dia: string | null; esfera: string | null; ejecutivo: string | null;
  }[];
  cotizaciones: { id: string; folio: string | null; fase: string | null; categorias: string[]; cerrada: boolean; descartada: boolean; dia: string | null; esfera: string | null }[];
  pedidos: { id: string; folio: string | null; estatus: string | null; estatus_salida: string | null; es_demo: boolean; categorias: string[]; dia: string | null }[];
  seguimientos: { dia: string | null; canal: string | null; motivo: string | null; observaciones: string | null; clase: "sistema" | "plantilla" | "persona"; senal: Motivo | null }[];
  totalSeguimientos: number;
}

const CLASE = { sistema: "Automático", plantilla: "Plantilla", persona: "Persona" };
const dia = (d: string | null) => (d ? diaCalendario(d) : "sin fecha");

/** Todo lo que se sabe de un teléfono y por qué entra o queda fuera. */
export function Expediente({ clave, alCargar, alCambiar }: { clave: string; alCargar?: (nombre: string) => void; alCambiar?: () => void }) {
  const [d, setD] = useState<Detalle>();
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const corte = new AbortController();
    setError("");
    api<Detalle>(`/seleccion/expediente/${encodeURIComponent(clave)}`, { senal: corte.signal }).then((r) => {
      setD(r);
      alCargar?.(titulo(r.contactos.find((c) => c.nombre)?.nombre));
    }, (x: unknown) => {
      if (!corte.signal.aborted) setError(x instanceof ErrorApi ? x.message : "No se pudo abrir el teléfono.");
    });
    return () => corte.abort();
    // alCargar solo pone el título.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, version]);

  async function bloquear(activo: boolean) {
    setGuardando(true);
    setError("");
    try {
      await api(`/seleccion/bloqueo/${encodeURIComponent(clave)}`, { metodo: "PUT", cuerpo: { activo } });
      setVersion((v) => v + 1);
      alCambiar?.();
    } catch (x) {
      setError(x instanceof ErrorApi ? x.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  }

  if (!d || d.clave !== clave) return error ? <p className="aviso error" role="alert">{error}</p> : <p className="cargando">Cargando…</p>;
  const { decision: x } = d;
  const r = x.registro;
  const bloqueado = x.razones.some((z) => z.motivo === "no_contactar");
  return (
    <div className="expediente">
      {error && <p className="aviso error" role="alert">{error}</p>}
      <section className={`decision ${x.turno ? "entra" : "fuera"}`}>
        <div className="encabezado">
          <h3>{x.turno ? "Puede recibir el mensaje" : "Queda fuera"}</h3>
          <span className="numero">{telefono(d.telefono ?? d.contactos[0]?.telefono ?? null)}</span>
        </div>
        {x.turno ? (
          <p>Turno {x.turno}: {TURNOS[x.turno]!.toLowerCase()}.</p>
        ) : (
          <ul className="razones">
            {x.razones.map((z) => (
              <li key={z.motivo}>
                <p><strong>{MOTIVOS[z.motivo]}.</strong> {z.detalle}.</p>
                {z.nota && <blockquote>{z.nota}</blockquote>}
              </li>
            ))}
          </ul>
        )}
        {!x.turno && x.libre && <p className="suave">Puede entrar desde el {diaCalendario(x.libre)}.</p>}
        <p className="suave">
          Lo representa su {r.tipo === "lead" ? "registro" : r.tipo === "oportunidad" ? "cotización" : "registro de cliente"} del {dia(r.dia)}: {frase(r.categoria)}, {titulo(r.esfera)}, {titulo(r.ejecutivo)}.
        </p>
        {d.telefono && (
          <button className="boton" disabled={guardando} onClick={() => void bloquear(!bloqueado)}>{bloqueado ? "Quitar No contactar" : "Marcar No contactar"}</button>
        )}
      </section>

      <h3>{d.contactos.length === 1 ? "Contacto" : `${d.contactos.length} contactos con este teléfono`}</h3>
      <ul className="renglones">
        {d.contactos.map((c) => (
          <li key={c.id}>
            <p><strong>{titulo(c.nombre)}</strong> <span className="suave">{TIPOS[c.es_cliente ? "cliente" : "lead"]}, alta {dia(c.dia)}</span></p>
            <p>{[frase(c.fase), frase(c.categoria), frase(c.perfil)].filter((t) => t !== "—").join(", ")}</p>
            <p className="suave">{titulo(c.esfera)}, {titulo(c.ejecutivo)}</p>
          </li>
        ))}
      </ul>

      <h3>Cotizaciones</h3>
      {d.cotizaciones.length === 0 ? <p className="suave">Ninguna.</p> : (
        <ul className="renglones">
          {d.cotizaciones.map((q) => (
            <li key={q.id}>
              <p><strong>{q.folio ?? "Sin folio"}</strong> <span className="suave">{dia(q.dia)}, {q.descartada ? "descartada" : q.cerrada ? "cerrada" : frase(q.fase).toLowerCase()}, {titulo(q.esfera)}</span></p>
              <p>{q.categorias.map(frase).join(", ") || "Sin categoría"}</p>
            </li>
          ))}
        </ul>
      )}

      <h3>Pedidos</h3>
      {d.pedidos.length === 0 ? <p className="suave">Ninguno.</p> : (
        <ul className="renglones">
          {d.pedidos.map((p) => (
            <li key={p.id}>
              <p><strong>{p.folio ?? "Sin folio"}</strong> <span className="suave">{dia(p.dia)}{p.es_demo ? ", demo" : ""}</span></p>
              <p>{frase(p.estatus)}{p.estatus_salida ? `, ${p.estatus_salida.toLowerCase()}` : ""}. {p.categorias.map(frase).join(", ")}</p>
            </li>
          ))}
        </ul>
      )}

      <h3>Seguimientos</h3>
      {d.seguimientos.length === 0 ? <p className="suave">Ninguno en los periodos descargados.</p> : (
        <ul className="renglones">
          {d.seguimientos.map((s, i) => (
            <li key={i} className={s.clase}>
              <p>
                <strong>{dia(s.dia)}</strong> <span className="suave">{CLASE[s.clase]}{s.clase === "persona" && s.canal ? `, ${s.canal.toLowerCase()}` : ""}</span>
                {s.senal && <span className="senal">{MOTIVOS[s.senal]}</span>}
              </p>
              <p className="nota">{s.observaciones || s.motivo || "Sin texto"}</p>
            </li>
          ))}
        </ul>
      )}
      {d.totalSeguimientos > d.seguimientos.length && <p className="suave">Se muestran los {d.seguimientos.length} más recientes de {numero(d.totalSeguimientos)}.</p>}
    </div>
  );
}
