import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "lucide-react";
import { cn } from "cn";
import { type ReactNode, useEffect, useRef } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// Las columnas menos importantes desaparecen según el ancho de la tabla, no de la ventana.
const DESDE = {
  sm: "hidden @lg/tabla:table-cell", md: "hidden @3xl/tabla:table-cell", lg: "hidden @4xl/tabla:table-cell", xl: "hidden @6xl/tabla:table-cell",
};

export interface Columna<F> {
  titulo: string;
  ver: (f: F) => ReactNode;
  orden?: string;
  desde?: keyof typeof DESDE;
  numero?: boolean;
  /** Ancho máximo antes de cortar el texto con puntos suspensivos. */
  clase?: string;
}

export const Doble = ({ arriba, abajo }: { arriba: ReactNode; abajo: ReactNode }) => (
  <>
    <div className="truncate">{arriba}</div>
    <div className="truncate text-xs text-muted-foreground tabular-nums">{abajo}</div>
  </>
);

/**
 * La primera columna abre el detalle. En el teléfono la tabla es una lista:
 * `resumen` es el renglón de abajo y `lado`, lo que va a la derecha.
 */
export function Tabla<F>({ nombre, columnas, filas, clave, abierta, alAbrir, resumen, lado, orden, alOrdenar, cargando, vacio, pagina }: {
  nombre: string; columnas: Columna<F>[]; filas: F[] | undefined; clave: (f: F) => string; abierta?: string | undefined; alAbrir?: (f: F) => (() => void) | undefined;
  resumen?: (f: F) => ReactNode; lado?: (f: F) => ReactNode; orden?: { por: string; dir: "asc" | "desc" } | undefined; alOrdenar?: (por: string, dir: "asc" | "desc") => void;
  cargando: boolean; vacio: ReactNode; pagina: string;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    caja.current?.scrollTo({ top: 0 });
    scrollTo({ top: 0 });
  }, [pagina]);

  return (
    <div
      ref={caja} tabIndex={0} role="region" aria-label={nombre} aria-busy={cargando}
      className="@container/tabla relative min-h-64 overflow-x-auto rounded-xl border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:flex-1 md:overflow-auto"
    >
      <table data-slot="table" className="w-full text-sm">
        <TableHeader className="sticky top-0 z-10 bg-card max-md:hidden shadow-[inset_0_-1px_0_var(--border)] [&_tr]:border-0">
          <TableRow className="hover:bg-transparent">
            {columnas.map((c) => {
              const activa = c.orden !== undefined && orden?.por === c.orden;
              const fechas = c.orden === "fecha" || c.orden === "aprobado";
              const Icono = !activa ? ChevronsUpDownIcon : orden!.dir === "asc" ? ArrowUpIcon : ArrowDownIcon;
              return (
                <TableHead key={c.titulo} className={cn("text-xs text-muted-foreground first:pl-3 last:pr-3", c.numero && "text-right", c.desde && DESDE[c.desde])} aria-sort={activa ? (orden!.dir === "asc" ? "ascending" : "descending") : undefined}>
                  {c.orden && alOrdenar ? (
                    <button
                      className={cn("-mx-1.5 inline-flex h-7 items-center gap-1 rounded-md px-1.5 hover:bg-muted hover:text-foreground", activa && "text-foreground")}
                      onClick={() => alOrdenar(c.orden!, activa ? (orden!.dir === "asc" ? "desc" : "asc") : fechas ? "desc" : "asc")}
                    >
                      {c.titulo}<Icono aria-hidden className={cn("size-3.5", !activa && "opacity-40")} />
                    </button>
                  ) : c.titulo}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody className={cn("transition-opacity", cargando && filas && "opacity-50")}>
          {!filas && cargando && Array.from({ length: 12 }, (_, i) => (
            <TableRow key={i} className="hover:bg-transparent">
              {columnas.map((c, j) => <TableCell key={c.titulo} className={cn("h-13 first:pl-3 last:pr-3", c.desde && DESDE[c.desde])}><Skeleton className={cn("h-4", j === 0 ? "w-40" : "w-20", c.numero && "ml-auto")} /></TableCell>)}
            </TableRow>
          ))}
          {filas?.map((f) => {
            const k = clave(f);
            const abrir = alAbrir?.(f);
            return (
              <TableRow
                key={k} data-state={k === abierta ? "selected" : undefined} className={cn(abrir && "cursor-pointer")}
                onClick={abrir ? () => { if (!getSelection()?.toString()) abrir(); } : undefined}
              >
                {columnas.map((c, i) => (
                  <TableCell key={c.titulo} className={cn("py-(--fila) first:pl-3 last:pr-3 max-md:py-2.5", c.numero && "text-right tabular-nums", c.desde && DESDE[c.desde])}>
                    <div className={cn("truncate", i === 0 && "max-w-[calc(100cqw-1.5rem)] @lg/tabla:max-w-64", i === 0 && lado && "flex items-start gap-3 @lg/tabla:block", c.clase)}>
                      <div className={cn(i === 0 && lado ? "min-w-0 flex-1" : "contents")}>
                      {i === 0 && abrir
                        ? <button className="block w-full truncate rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={(e) => { e.stopPropagation(); abrir(); }}>{c.ver(f)}</button>
                        : c.ver(f)}
                      {i === 0 && resumen && <div className="mt-1 truncate text-xs text-muted-foreground @lg/tabla:hidden">{resumen(f)}</div>}
                      </div>
                      {i === 0 && lado && <div className="shrink-0 pt-0.5 text-right text-xs text-muted-foreground tabular-nums @lg/tabla:hidden">{lado(f)}</div>}
                    </div>
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </table>
      {filas?.length === 0 && !cargando && vacio}
    </div>
  );
}
