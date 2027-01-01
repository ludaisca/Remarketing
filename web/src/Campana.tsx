import { BellIcon, CircleAlertIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { cn } from "cn";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { api } from "./api";
import { useEstado, useLectura } from "./estado";
import { haceCuanto } from "./formato";
import { Enlace } from "./ruta";

interface Novedad { id: number; tono: "bien" | "ojo" | "mal"; titulo: string; texto: string | null; ruta: string | null; creada_en: string }
const ICONO = { bien: [CircleCheckIcon, "text-success"], ojo: [TriangleAlertIcon, "text-warning"], mal: [CircleAlertIcon, "text-destructive"] } as const;

/** Lo que pasó mientras nadie miraba: números con problemas, plantillas aprobadas, personas por atender. */
export function Campana({ className }: { className?: string }) {
  const n = useEstado().pulso?.novedades ?? 0;
  const [abierta, setAbierta] = useState(false);
  const telefono = useIsMobile();
  const boton = (
    <Button variant="ghost" size="icon" aria-label={n ? `Avisos: ${n} sin leer` : "Avisos"} title="Avisos" className={cn("relative", className)} onClick={telefono ? () => setAbierta(true) : undefined}>
      <BellIcon />
      {n > 0 && <span aria-hidden className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.625rem] leading-none font-semibold text-white tabular-nums dark:text-black">{n > 9 ? "9+" : n}</span>}
    </Button>
  );
  if (telefono) {
    return (
      <>
        {boton}
        <Sheet open={abierta} onOpenChange={setAbierta}>
          <SheetContent side="bottom" className="max-h-[80dvh] gap-0 rounded-t-2xl pb-[env(safe-area-inset-bottom)]">
            <SheetHeader><SheetTitle>Avisos</SheetTitle><SheetDescription className="sr-only">Lo más reciente primero</SheetDescription></SheetHeader>
            <Lista alElegir={() => setAbierta(false)} />
          </SheetContent>
        </Sheet>
      </>
    );
  }
  return (
    <Popover open={abierta} onOpenChange={setAbierta}>
      <PopoverTrigger render={boton} />
      <PopoverContent align="end" className="w-96 gap-0 p-0">
        <h2 className="border-b px-4 py-3 font-medium">Avisos</h2>
        <Lista alElegir={() => setAbierta(false)} />
      </PopoverContent>
    </Popover>
  );
}

function Lista({ alElegir }: { alElegir: () => void }) {
  const { refrescarPulso } = useEstado();
  const { datos, error } = useLectura<{ vistas: number; novedades: Novedad[] }>("/novedades/lista");
  const ultima = datos?.novedades[0]?.id;
  useEffect(() => {
    if (ultima !== undefined) void api("/novedades/vistas", { metodo: "PUT", cuerpo: { hasta: ultima } }).then(refrescarPulso, () => {});
  }, [ultima, refrescarPulso]);
  if (!datos) return error ? <p className="p-4 text-destructive">{error}</p> : <div className="grid gap-3 p-4" role="status" aria-label="Cargando"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>;
  if (!datos.novedades.length) return <p className="px-4 py-8 text-center text-muted-foreground">No hay avisos. Aquí aparece lo que necesita atención, como un número con mala calidad o una plantilla rechazada.</p>;
  return (
    <ul className="min-h-0 divide-y overflow-y-auto md:max-h-96">
      {datos.novedades.map((v) => {
        const [Icono, color] = ICONO[v.tono];
        const cuerpo = (
          <>
            <Icono aria-hidden className={cn("mt-0.5 size-4 shrink-0", color)} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2"><span className={cn("min-w-0 flex-1", v.id > datos.vistas && "font-medium")}>{v.titulo}</span><span className="shrink-0 text-xs text-muted-foreground tabular-nums">{haceCuanto(v.creada_en)}</span></span>
              {v.texto && <span className="mt-0.5 line-clamp-3 text-muted-foreground">{v.texto}</span>}
            </span>
          </>
        );
        const clase = cn("flex gap-3 px-4 py-3 text-sm", v.id > datos.vistas && "bg-primary/5");
        return <li key={v.id}>{v.ruta ? <Enlace a={v.ruta} onClick={alElegir} className={cn(clase, "outline-none hover:bg-muted focus-visible:bg-muted")}>{cuerpo}</Enlace> : <div className={clase}>{cuerpo}</div>}</li>;
      })}
    </ul>
  );
}
