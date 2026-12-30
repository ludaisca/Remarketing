import { useEffect, useState } from "react";
import { api, ErrorApi } from "./api";
import { type Producto, productosDe } from "./Datos";
import { fecha, fechaHora, frase, numero, telefono, titulo } from "./formato";
import { Cajon } from "./piezas";

interface Detalle {
  contacto: {
    id: string; nombre: string | null; telefono: string | null; telefono_alterno: string | null; es_cliente: boolean; es_oportunidad: boolean; fase: string | null;
    categoria: string | null; perfil: string | null; esfera: string | null; ejecutivo: string | null; creado_en: string | null; ausente: boolean;
  };
  cotizaciones: { id: string; folio: string | null; fase: string | null; categorias: string[]; productos: Producto[]; cerrada: boolean; descartada: boolean; ejecutivo: string | null; fecha: string | null }[];
  pedidos: { id: string; folio: string | null; estatus: string | null; estatus_salida: string | null; es_demo: boolean; categorias: string[]; creado_en: string | null }[];
  seguimientos: { id: string; fecha: string | null; canal: string | null; motivo: string | null; observaciones: string | null; ejecutivo: string | null }[];
  totalSeguimientos: number;
}

export function Ficha({ id, alCerrar }: { id: string; alCerrar: () => void }) {
  const [d, setD] = useState<Detalle>();
  const [error, setError] = useState("");

  useEffect(() => {
    const corte = new AbortController();
    api<Detalle>(`/datos/contacto/${encodeURIComponent(id)}`, { senal: corte.signal }).then(setD, (x: unknown) => {
      if (!corte.signal.aborted) setError(x instanceof ErrorApi ? x.message : "No se pudo abrir el contacto.");
    });
    return () => corte.abort();
  }, [id]);

  const c = d?.contacto;
  return (
    <Cajon titulo={c ? titulo(c.nombre) : error ? "Contacto" : "Cargando…"} alCerrar={alCerrar}>
      {error && <p className="aviso error" role="alert">{error}</p>}
      {c && d && (
        <>
          {c.ausente && <p className="aviso ojo">Este contacto ya no aparece en Limenka.</p>}
          <dl className="hechos">
            <div><dt>Teléfono</dt><dd>{telefono(c.telefono)}</dd></div>
            {c.telefono_alterno && <div><dt>Alterno</dt><dd>{telefono(c.telefono_alterno)}</dd></div>}
            <div><dt>Tipo</dt><dd>{c.es_cliente ? "Cliente" : c.es_oportunidad ? "Oportunidad" : "Lead"}</dd></div>
            <div><dt>Fase</dt><dd>{frase(c.fase)}</dd></div>
            <div><dt>Categoría</dt><dd>{frase(c.categoria)}</dd></div>
            <div><dt>Perfil</dt><dd>{frase(c.perfil)}</dd></div>
            <div><dt>Esfera</dt><dd>{titulo(c.esfera)}</dd></div>
            <div><dt>Ejecutivo</dt><dd>{titulo(c.ejecutivo)}</dd></div>
            <div><dt>Alta</dt><dd>{fecha(c.creado_en)}</dd></div>
          </dl>

          <h3>Cotizaciones</h3>
          {d.cotizaciones.length === 0 ? <p className="suave">Ninguna descargada.</p> : (
            <ul className="renglones">
              {d.cotizaciones.map((q) => (
                <li key={q.id}>
                  <p><strong>{q.folio ?? "Sin folio"}</strong> <span className="suave">{fecha(q.fecha)}, {q.descartada ? "descartada" : q.cerrada ? "cerrada" : "abierta"}{q.fase ? `, ${frase(q.fase).toLowerCase()}` : ""}</span></p>
                  <p>{productosDe(q.productos) || "Sin productos"}</p>
                </li>
              ))}
            </ul>
          )}

          <h3>Pedidos</h3>
          {d.pedidos.length === 0 ? <p className="suave">Ninguno descargado.</p> : (
            <ul className="renglones">
              {d.pedidos.map((p) => (
                <li key={p.id}>
                  <p><strong>{p.folio ?? "Sin folio"}</strong> <span className="suave">{fecha(p.creado_en)}{p.es_demo ? ", demo" : ""}</span></p>
                  <p>{frase(p.estatus)}{p.estatus_salida ? `, ${p.estatus_salida.toLowerCase()}` : ""}. {p.categorias.map(frase).join(", ")}</p>
                </li>
              ))}
            </ul>
          )}

          <h3>Seguimientos</h3>
          {d.seguimientos.length === 0 ? <p className="suave">Ninguno en los periodos descargados.</p> : (
            <>
              <ul className="renglones">
                {d.seguimientos.map((s) => (
                  <li key={s.id}>
                    <p><strong>{frase(s.canal)}</strong> <span className="suave">{fechaHora(s.fecha)}, {titulo(s.ejecutivo)}</span></p>
                    {s.motivo && s.motivo.toLowerCase() !== s.canal?.toLowerCase() && <p className="suave">{s.motivo}</p>}
                    {s.observaciones && <p className="nota">{s.observaciones}</p>}
                  </li>
                ))}
              </ul>
              {d.totalSeguimientos > d.seguimientos.length && <p className="suave">Se muestran los {d.seguimientos.length} más recientes de {numero(d.totalSeguimientos)}.</p>}
            </>
          )}
        </>
      )}
    </Cajon>
  );
}
