import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, CircleAlertIcon, CirclePlusIcon, CopyIcon, SearchIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { cn } from "cn";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import type { Tipo } from "./api";
import { numero } from "./formato";
import { TIPOS } from "./reglas-texto";
import { useTituloDePagina } from "./ruta";

/** `fija` llena la ventana y deja que solo la tabla se desplace (en el teléfono se desplaza la página). */
export function Pagina({ titulo, acciones, fija, children }: { titulo: string; acciones?: ReactNode; fija?: boolean; children: ReactNode }) {
  useTituloDePagina(titulo);
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col", fija && "md:h-svh md:flex-none")}>
      <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-1 h-4! self-center!" />
        <h1 className="truncate font-heading font-medium">{titulo}</h1>
        {acciones && <div className="ml-auto flex items-center gap-2">{acciones}</div>}
      </header>
      <div className={cn("flex min-h-0 flex-1 flex-col gap-4 p-4", !fija && "mx-auto w-full max-w-6xl gap-6 md:p-6")}>{children}</div>
    </div>
  );
}

export function Aviso({ tono, children, accion }: { tono: "error" | "ojo"; children: ReactNode; accion?: ReactNode }) {
  const Icono = tono === "error" ? CircleAlertIcon : TriangleAlertIcon;
  return (
    <Alert variant={tono === "error" ? "destructive" : "default"} role={tono === "error" ? "alert" : "status"} className={cn(tono === "ojo" && "border-warning/30 bg-warning/5")}>
      <Icono className={cn(tono === "ojo" && "text-warning!")} />
      <AlertDescription className={cn(tono === "ojo" && "text-foreground")}>{children}</AlertDescription>
      {accion && <div className="col-start-2 mt-1.5">{accion}</div>}
    </Alert>
  );
}

export function Vacio({ icono, titulo, children, accion, className }: { icono: ReactNode; titulo: string; children?: ReactNode; accion?: ReactNode; className?: string }) {
  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyMedia variant="icon">{icono}</EmptyMedia>
        <EmptyTitle>{titulo}</EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {accion && <EmptyContent>{accion}</EmptyContent>}
    </Empty>
  );
}

const PUNTO: Record<Tipo, string> = { oportunidad: "bg-primary", cliente: "bg-success", lead: "bg-muted-foreground/50" };
export function EtiquetaTipo({ tipo }: { tipo: Tipo }) {
  return (
    <Badge variant="outline" className="font-normal">
      <span aria-hidden className={cn("size-1.5 rounded-full", PUNTO[tipo])} />
      {TIPOS[tipo]}
    </Badge>
  );
}

export function Confirmar({ abierto, titulo, children, accion, peligro, alConfirmar, alCerrar }: {
  abierto: boolean; titulo: string; children: ReactNode; accion: string; peligro?: boolean; alConfirmar: () => void; alCerrar: () => void;
}) {
  return (
    <AlertDialog open={abierto} onOpenChange={(a) => !a && alCerrar()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{children}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Volver</AlertDialogCancel>
          <AlertDialogAction variant={peligro ? "destructive" : "default"} onClick={() => { alConfirmar(); alCerrar(); }}>{accion}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Panel lateral con el detalle de un renglón. Las flechas pasan al renglón anterior o siguiente. */
export function Cajon({ abierto, titulo, bajada, alCerrar, anterior, siguiente, children }: {
  abierto: boolean; titulo: string; bajada: ReactNode; alCerrar: () => void; anterior?: (() => void) | undefined; siguiente?: (() => void) | undefined; children: ReactNode;
}) {
  const cuerpo = useRef<HTMLDivElement>(null);
  return (
    <Sheet open={abierto} onOpenChange={(a) => !a && alCerrar()}>
      <SheetContent showCloseButton={false} className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <SheetHeader className="flex-row items-start gap-3 border-b">
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate">{titulo}</SheetTitle>
            <SheetDescription className="tabular-nums" render={<div />}>{bajada}</SheetDescription>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="icon-sm" aria-label="Anterior" title="Anterior" disabled={!anterior} onClick={() => { anterior?.(); cuerpo.current?.scrollTo({ top: 0 }); }}><ChevronUpIcon /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Siguiente" title="Siguiente" disabled={!siguiente} onClick={() => { siguiente?.(); cuerpo.current?.scrollTo({ top: 0 }); }}><ChevronDownIcon /></Button>
            <SheetClose render={<Button variant="ghost" size="icon-sm" aria-label="Cerrar" title="Cerrar" />}><XIcon /></SheetClose>
          </div>
        </SheetHeader>
        <div ref={cuerpo} className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

/** El último valor que no fue indefinido: deja el contenido en su lugar mientras un panel se cierra. */
export function useUltimo<T>(valor: T | undefined): T | undefined {
  const r = useRef(valor);
  if (valor !== undefined) r.current = valor;
  return r.current;
}

export function Paginas({ total, pagina, porPagina, alCambiar }: { total: number; pagina: number; porPagina: number; alCambiar: (p: number) => void }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (total === 0) return null;
  const primero = (pagina - 1) * porPagina + 1;
  return (
    <nav aria-label="Páginas" className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground tabular-nums">
      <span>{numero(Math.min(primero, total))}–{numero(Math.min(pagina * porPagina, total))} de {numero(total)}</span>
      <div className="flex items-center gap-2">
        <span>Página {numero(pagina)} de {numero(paginas)}</span>
        <Button variant="outline" size="icon" aria-label="Página anterior" disabled={pagina <= 1} onClick={() => alCambiar(pagina - 1)}><ChevronLeftIcon /></Button>
        <Button variant="outline" size="icon" aria-label="Página siguiente" disabled={pagina >= paginas} onClick={() => alCambiar(pagina + 1)}><ChevronRightIcon /></Button>
      </div>
    </nav>
  );
}

export function Buscador({ valor, pista, alCambiar }: { valor: string; pista: string; alCambiar: (t: string) => void }) {
  const [texto, setTexto] = useState(valor);
  const enviado = useRef(valor);
  const cambiar = useRef(alCambiar);
  cambiar.current = alCambiar;

  // "Quitar filtros" o el botón Atrás cambian el valor desde afuera.
  useEffect(() => {
    if (valor !== enviado.current) {
      enviado.current = valor;
      setTexto(valor);
    }
  }, [valor]);

  useEffect(() => {
    const limpio = texto.trim();
    if (limpio === enviado.current) return;
    const reloj = setTimeout(() => {
      enviado.current = limpio;
      cambiar.current(limpio);
    }, 350);
    return () => clearTimeout(reloj);
  }, [texto]);

  return (
    <InputGroup className="w-full sm:w-64">
      <InputGroupAddon><SearchIcon /></InputGroupAddon>
      <InputGroupInput aria-label={`Buscar por ${pista.toLowerCase()}`} value={texto} placeholder={pista} maxLength={100} onChange={(e) => setTexto(e.target.value)} />
      {texto && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton size="icon-xs" aria-label="Borrar la búsqueda" onClick={() => setTexto("")}><XIcon /></InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** El botón de un filtro: punteado cuando no hay nada elegido, con el valor cuando sí. */
export function BotonFiltro({ titulo, elegido }: { titulo: string; elegido: string | undefined }) {
  return (
    <PopoverTrigger render={<Button variant="outline" aria-label={elegido ? `${titulo}: ${elegido}` : `Filtrar por ${titulo.toLowerCase()}`} className={cn(!elegido && "border-dashed")} />}>
      {!elegido && <CirclePlusIcon data-icon="inline-start" className="text-muted-foreground" />}
      {titulo}
      {elegido && (
        <>
          <Separator orientation="vertical" className="h-4! self-center!" />
          <span className="max-w-44 truncate font-normal text-primary">{elegido}</span>
        </>
      )}
    </PopoverTrigger>
  );
}

export function Filtro({ titulo, todos, valor, valores, alElegir }: { titulo: string; todos: string; valor: string; valores: [valor: string, texto: string][]; alElegir: (v: string | null) => void }) {
  const [abierto, setAbierto] = useState(false);
  const elegir = (v: string | null) => {
    setAbierto(false);
    alElegir(v);
  };
  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <BotonFiltro titulo={titulo} elegido={valor ? (valores.find(([v]) => v === valor)?.[1] ?? valor) : undefined} />
      <PopoverContent align="start" className="w-64 p-0">
        <Command filter={(v, busqueda, claves) => (sinAcentos(claves?.[0] ?? v).includes(sinAcentos(busqueda)) ? 1 : 0)}>
          {valores.length > 8 && <CommandInput placeholder={titulo} />}
          <CommandList>
            <CommandEmpty>Sin resultados.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="·todos" keywords={[todos]} data-checked={!valor} onSelect={() => elegir(null)}>{todos}</CommandItem>
              {valores.map(([v, t]) => (
                <CommandItem key={v} value={v} keywords={[t]} data-checked={v === valor} onSelect={() => elegir(v)}><span className="truncate">{t}</span></CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Lista corta dentro de un formulario. */
export function Elegir({ id, valor, valores, alCambiar }: { id: string; valor: string; valores: [valor: string, texto: string][]; alCambiar: (v: string) => void }) {
  return (
    <Select items={valores.map(([value, label]) => ({ value, label }))} value={valor} onValueChange={(v) => v !== null && alCambiar(v)}>
      <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>{valores.map(([v, t]) => <SelectItem key={v} value={v}>{t}</SelectItem>)}</SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** Un dato para pegar en otro lado. */
export function Copiar({ id, valor }: { id: string; valor: string }) {
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const reloj = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(reloj);
  }, [copiado]);
  return (
    <InputGroup>
      <InputGroupInput id={id} readOnly value={valor} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="xs" onClick={() => void navigator.clipboard.writeText(valor).then(() => setCopiado(true), () => document.getElementById(id)?.focus())}>
          {copiado ? <CheckIcon /> : <CopyIcon />}{copiado ? "Copiado" : "Copiar"}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

const TONOS = { bien: "bg-success", ojo: "bg-warning", mal: "bg-destructive", nada: "bg-muted-foreground/50", azul: "bg-primary" };
export type Tono = keyof typeof TONOS;
export const Estado = ({ tono, children }: { tono: Tono; children: ReactNode }) => (
  <Badge variant="outline" className="font-normal"><span aria-hidden className={cn("size-1.5 rounded-full", TONOS[tono])} />{children}</Badge>
);

/** Datos en pares, para fichas y tarjetas. */
export const Dato = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <div className="min-w-0"><dt className="text-xs text-muted-foreground">{titulo}</dt><dd className="truncate">{children}</dd></div>
);

/** Formulario en una ventana. Al guardar bien se cierra solo. */
export function Ventana({ abierta, titulo, bajada, accion, ocupado, error, ancha, desactivada, alGuardar, alCerrar, children }: {
  abierta: boolean; titulo: string; bajada?: ReactNode; accion?: string; ocupado?: boolean; error?: string; ancha?: boolean; desactivada?: boolean;
  alGuardar?: (d: FormData) => void; alCerrar: () => void; children: ReactNode;
}) {
  return (
    <Dialog open={abierta} onOpenChange={(a) => !a && alCerrar()}>
      <DialogContent className={cn("max-h-[calc(100svh-2rem)] overflow-y-auto", ancha && "sm:max-w-2xl")}>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          {bajada && <DialogDescription>{bajada}</DialogDescription>}
        </DialogHeader>
        <form className="grid min-w-0 gap-4" onSubmit={(e) => { e.preventDefault(); alGuardar?.(new FormData(e.currentTarget)); }}>
          {children}
          {error && <Aviso tono="error">{error}</Aviso>}
          {accion && (
            <DialogFooter>
              <Button type="button" variant="outline" onClick={alCerrar}>Volver</Button>
              <Button type="submit" disabled={ocupado || desactivada}>{ocupado && <Spinner data-icon="inline-start" />}{accion}</Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
