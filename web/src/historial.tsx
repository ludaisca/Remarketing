import { type ReactNode } from "react";
import { numero } from "./formato";

/** Sección de una ficha: título con su cuenta y los renglones, o una frase si no hay nada. */
export function Seccion({ titulo, cuenta, vacio, children }: { titulo: string; cuenta?: number | undefined; vacio?: string; children?: ReactNode }) {
  return (
    <section className="grid grid-cols-1 gap-2">
      <h3 className="flex items-baseline gap-2 text-sm font-medium">{titulo}{cuenta ? <span className="font-normal text-muted-foreground tabular-nums">{numero(cuenta)}</span> : null}</h3>
      {cuenta === 0 ? <p className="text-sm text-muted-foreground">{vacio}</p> : <ul className="divide-y rounded-lg border text-sm">{children}</ul>}
    </section>
  );
}

export function Renglon({ titulo, lado, children }: { titulo: ReactNode; lado?: ReactNode; children?: ReactNode }) {
  return (
    <li className="grid grid-cols-1 gap-0.5 px-3 py-2.5">
      <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 font-medium">{titulo}</span><span className="shrink-0 text-xs text-muted-foreground tabular-nums">{lado}</span></div>
      {children}
    </li>
  );
}
