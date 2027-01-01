import { type ReactNode, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "./api";
import { type Producto, productosDe } from "./Datos";
import { mensajeDe } from "./estado";
import { fecha, fechaHora, frase, numero, telefono, titulo } from "./formato";
import { Renglon, Seccion } from "./historial";
import { Aviso, EtiquetaTipo } from "./piezas";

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

const Hecho = ({ nombre, children }: { nombre: string; children: ReactNode }) => <div className="min-w-0"><dt className="text-xs text-muted-foreground">{nombre}</dt><dd className="wrap-break-word">{children}</dd></div>;
const unir = (...t: (string | null | undefined)[]) => t.filter((x) => x && x !== "—").join(" · ");

/** Todo lo que se descargó de un contacto. */
export function Ficha({ id }: { id: string }) {
  const [d, setD] = useState<Detalle>();
  const [error, setError] = useState("");

  useEffect(() => {
    const corte = new AbortController();
    setError("");
    api<Detalle>(`/datos/contacto/${encodeURIComponent(id)}`, { senal: corte.signal }).then(setD, (x: unknown) => {
      if (!corte.signal.aborted) setError(mensajeDe(x, "No se pudo abrir el contacto."));
    });
    return () => corte.abort();
  }, [id]);

  if (error) return <Aviso tono="error">{error}</Aviso>;
  if (!d || d.contacto.id !== id) return <div className="grid gap-4" role="status" aria-label="Cargando"><Skeleton className="h-36 rounded-xl" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>;
  const c = d.contacto;
  return (
    <>
      {c.ausente && <Aviso tono="ojo">Este contacto ya no aparece en Limenka.</Aviso>}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
        {c.telefono_alterno && <Hecho nombre="Teléfono alterno"><span className="tabular-nums">{telefono(c.telefono_alterno)}</span></Hecho>}
        <Hecho nombre="Tipo"><EtiquetaTipo tipo={c.es_cliente ? "cliente" : c.es_oportunidad ? "oportunidad" : "lead"} /></Hecho>
        <Hecho nombre="Fase">{frase(c.fase)}</Hecho>
        <Hecho nombre="Categoría">{frase(c.categoria)}</Hecho>
        <Hecho nombre="Perfil">{frase(c.perfil)}</Hecho>
        <Hecho nombre="Ejecutivo">{titulo(c.ejecutivo)}</Hecho>
        <Hecho nombre="Esfera">{titulo(c.esfera)}</Hecho>
        <Hecho nombre="Alta">{fecha(c.creado_en)}</Hecho>
      </dl>

      <Seccion titulo="Cotizaciones" cuenta={d.cotizaciones.length} vacio="Ninguna descargada.">
        {d.cotizaciones.map((q) => (
          <Renglon key={q.id} titulo={q.folio ?? "Sin folio"} lado={fecha(q.fecha)}>
            <p>{productosDe(q.productos) || "Sin productos"}</p>
            <p className="text-muted-foreground">{unir(q.descartada ? "Descartada" : q.cerrada ? "Cerrada" : "Abierta", frase(q.fase))}</p>
          </Renglon>
        ))}
      </Seccion>

      <Seccion titulo="Pedidos" cuenta={d.pedidos.length} vacio="Ninguno descargado.">
        {d.pedidos.map((p) => (
          <Renglon key={p.id} titulo={<>{p.folio ?? "Sin folio"}{p.es_demo && <Badge variant="secondary" className="ml-2">Demo</Badge>}</>} lado={fecha(p.creado_en)}>
            <p>{p.categorias.map(frase).join(", ") || "Sin categoría"}</p>
            <p className="text-muted-foreground">{unir(frase(p.estatus), frase(p.estatus_salida))}</p>
          </Renglon>
        ))}
      </Seccion>

      <div className="grid grid-cols-1 gap-2">
        <Seccion titulo="Seguimientos" cuenta={d.totalSeguimientos} vacio="Ninguno en los periodos descargados.">
          {d.seguimientos.map((s) => (
            <Renglon key={s.id} titulo={frase(s.canal)} lado={fechaHora(s.fecha)}>
              {s.observaciones && <p className="whitespace-pre-line wrap-anywhere">{s.observaciones}</p>}
              <p className="text-muted-foreground">{unir(s.motivo?.toLowerCase() === s.canal?.toLowerCase() ? null : s.motivo, titulo(s.ejecutivo))}</p>
            </Renglon>
          ))}
        </Seccion>
        {d.totalSeguimientos > d.seguimientos.length && <p className="text-xs text-muted-foreground">Se muestran los {d.seguimientos.length} más recientes de {numero(d.totalSeguimientos)}.</p>}
      </div>
    </>
  );
}
