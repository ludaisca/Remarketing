import { ArrowRightIcon, CheckIcon } from "lucide-react";
import { cn } from "cn";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePermiso } from "./estado";
import { Enlace } from "./ruta";

export interface Paso { hecho: boolean; titulo: string; detalle: string; a: string; soloAdmin?: boolean }

/** Lo que falta para algo, leído del estado real de la app. */
export function Pasos({ titulo, listo, pasos }: { titulo: string; listo: string; pasos: Paso[] }) {
  const { admin } = usePermiso();
  const hechos = pasos.filter((p) => p.hecho).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>{titulo}</h2></CardTitle>
        <CardDescription>{hechos === pasos.length ? listo : `${hechos} de ${pasos.length} listos`}</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="-mx-2 -mb-2 grid">
          {pasos.map((p) => {
            const cuerpo = (
              <>
                <span aria-hidden className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border", p.hecho ? "border-transparent bg-primary text-primary-foreground" : "border-muted-foreground/50")}>{p.hecho && <CheckIcon className="size-3.5" />}</span>
                <span className="min-w-0 flex-1 leading-snug"><span className={cn("block font-medium", p.hecho && "text-muted-foreground")}>{p.titulo}<span className="sr-only">{p.hecho ? ", listo" : ", pendiente"}</span></span><span className="block text-xs text-muted-foreground tabular-nums">{p.detalle}</span></span>
              </>
            );
            const clase = "flex items-center gap-3 rounded-lg px-2 py-2";
            return <li key={p.a}>{p.soloAdmin && !admin ? <div className={clase}>{cuerpo}</div> : <Enlace a={p.a} className={cn(clase, "outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50")}>{cuerpo}<ArrowRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" /></Enlace>}</li>;
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
