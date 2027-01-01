import { cn } from "cn";
import { type CSSProperties, useState } from "react";
import type { Cobertura } from "./api";
import { compacto, diasDelMes, nombreMes, numero } from "./formato";
import { ir } from "./ruta";

const INICIALES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const TONO = "bg-[color-mix(in_oklab,var(--primary)_calc(var(--fuerza)*55%),var(--card))]";

/**
 * Qué hay descargado, mes por mes. El tono es la cantidad de contactos y la
 * línea inferior, cuántos días del mes tienen sus seguimientos completos: sin
 * ellos no se puede saber si a alguien se le contactó.
 */
export function Mapa({ cobertura, hoy, enCurso }: { cobertura: Cobertura; hoy: string; enCurso: boolean }) {
  const { meses } = cobertura;
  const claves = Object.keys(meses);
  const [visto, setVisto] = useState<string>();
  const primero = Number((claves[0] ?? hoy).slice(0, 4));
  const ultimo = Number(hoy.slice(0, 4));
  const anios = Array.from({ length: ultimo - primero + 1 }, (_, i) => ultimo - i);
  // El tope del tono es el percentil 95: una importación masiva en un solo mes
  // no debe dejar a todos los demás del mismo color.
  const cuentas = Object.values(meses).map((m) => m.contactos ?? 0).sort((a, b) => a - b);
  const tope = Math.max(1, cuentas[Math.floor((cuentas.length - 1) * 0.95)] ?? 1);
  const mostrado = visto ?? hoy.slice(0, 7);
  const m = meses[mostrado] ?? {};

  return (
    <div className="@container grid gap-3" onMouseLeave={() => setVisto(undefined)}>
      <div className="grid grid-cols-[2.25rem_repeat(12,minmax(0,1fr))] items-center gap-0.5 text-xs tabular-nums">
        <span />
        {INICIALES.map((i) => <span key={i} className="text-center text-muted-foreground" aria-hidden>{i.slice(0, 1)}<span className="hidden @md:inline">{i.slice(1)}</span></span>)}
        {anios.map((anio) => [
          <span key={anio} className="text-muted-foreground">{anio}</span>,
          ...INICIALES.map((_, i) => {
            const clave = `${anio}-${String(i + 1).padStart(2, "0")}`;
            if (clave > hoy.slice(0, 7)) return <span key={clave} />;
            const x = meses[clave] ?? {};
            const n = x.contactos ?? 0;
            const marca = x.fallidos ? "falla" : enCurso && x.pendientes ? "falta" : "";
            return (
              <button
                key={clave}
                className={cn(
                  "relative h-8 overflow-hidden rounded-sm outline-none hover:ring-2 hover:ring-ring focus-visible:ring-2 focus-visible:ring-ring", TONO, !n && !marca && "bg-muted/60",
                  marca === "falla" && "ring-1 ring-destructive ring-inset", marca === "falta" && "ring-1 ring-border ring-inset motion-safe:animate-pulse",
                )}
                style={{ "--fuerza": n ? 0.12 + 0.88 * Math.min(1, n / tope) : 0 } as CSSProperties}
                aria-label={`${nombreMes(clave)}: ${numero(n)} contactos${marca === "falla" ? ", no se pudo descargar" : marca === "falta" ? ", por descargar" : ""}`}
                onMouseEnter={() => setVisto(clave)}
                onFocus={() => setVisto(clave)}
                onClick={() => ir(`/datos/contactos?desde=${clave}-01&hasta=${clave}-${diasDelMes(clave)}`)}
              >
                <span className="hidden @lg:inline">{n ? compacto(n) : ""}</span>
                <span className="absolute bottom-0 left-0 h-[3px] bg-primary" style={{ width: `${Math.min(1, (x.diasNotas ?? 0) / diasDelMes(clave)) * 100}%` }} />
              </button>
            );
          }),
        ])}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-sm">
        <p>
          <span className="font-medium">{nombreMes(mostrado)}</span>: {numero(m.contactos ?? 0)} contactos, {numero(m.cotizaciones ?? 0)} cotizaciones, {numero(m.pedidos ?? 0)} pedidos.{" "}
          {m.diasNotas ? `Seguimientos de ${Math.min(m.diasNotas, diasDelMes(mostrado))} de ${diasDelMes(mostrado)} días.` : "Sin seguimientos."}
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <Clave muestra={cn("size-3 rounded-xs", TONO)}>Contactos</Clave>
          <Clave muestra="h-[3px] w-4 bg-primary">Días con seguimientos</Clave>
          {enCurso && <Clave muestra="size-3 rounded-xs bg-muted ring-1 ring-border ring-inset">Por descargar</Clave>}
          {Object.values(meses).some((x) => x.fallidos) && <Clave muestra="size-3 rounded-xs ring-1 ring-destructive ring-inset">Con fallas</Clave>}
        </ul>
      </div>
    </div>
  );
}

const Clave = ({ muestra, children }: { muestra: string; children: string }) => (
  <li className="flex items-center gap-1.5"><span aria-hidden className={muestra} style={{ "--fuerza": 0.7 } as CSSProperties} />{children}</li>
);
