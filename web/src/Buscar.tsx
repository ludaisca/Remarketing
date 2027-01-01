import { ImagePlusIcon, LogOutIcon, MessagesSquareIcon, MoonIcon, SparklesIcon, SunIcon, UserRoundIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { api } from "./api";
import { esOscuro, ponerApariencia, useApariencia } from "./apariencia";
import { usePermiso } from "./estado";
import { Ficha } from "./Ficha";
import { telefono, titulo } from "./formato";
import { AREAS, visibles } from "./mapa";
import { Cajon, sinAcentos, useUltimo } from "./piezas";
import { ir } from "./ruta";

interface Contacto { id: string; nombre: string; telefono: string | null; ejecutivo: string | null }
interface Chat { numero_id: string; telefono: string; nombre: string | null; numero: string }

/** Un solo buscador para páginas, personas, conversaciones y acciones. Se abre con Ctrl+K. */
export function Buscar({ abierto, alCambiar, alSalir }: { abierto: boolean; alCambiar: (a: boolean) => void; alSalir: () => void }) {
  const { admin, edita } = usePermiso();
  const [texto, setTexto] = useState("");
  const [gente, setGente] = useState<{ contactos: Contacto[]; chats: Chat[] }>({ contactos: [], chats: [] });
  const [buscando, setBuscando] = useState(false);
  const [contacto, setContacto] = useState<Contacto>();
  const visto = useUltimo(contacto);
  const oscuro = esOscuro(useApariencia());

  useEffect(() => {
    const atajo = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      alCambiar(true);
    };
    addEventListener("keydown", atajo);
    return () => removeEventListener("keydown", atajo);
  }, [alCambiar]);
  useEffect(() => {
    if (!abierto) setTexto("");
  }, [abierto]);
  useEffect(() => {
    const t = texto.trim();
    if (t.length < 3) {
      setGente({ contactos: [], chats: [] });
      return setBuscando(false);
    }
    const corte = new AbortController();
    setBuscando(true);
    const reloj = setTimeout(() => {
      const q = encodeURIComponent(t);
      const leer = <T,>(r: string) => api<{ filas: T[] }>(r, { senal: corte.signal }).then((x) => x.filas.slice(0, 6), () => []);
      void Promise.all([leer<Contacto>(`/datos/contactos?texto=${q}`), leer<Chat>(`/chats?cuantos=6&texto=${q}`)]).then(([contactos, chats]) => {
        if (corte.signal.aborted) return;
        setGente({ contactos, chats });
        setBuscando(false);
      });
    }, 250);
    return () => {
      clearTimeout(reloj);
      corte.abort();
    };
  }, [texto]);

  const hacer = (f: () => void) => () => {
    alCambiar(false);
    f();
  };
  return (
    <>
      <CommandDialog open={abierto} onOpenChange={alCambiar} title="Buscar" description="Busca una página, una persona o una acción">
        <Command filter={(v, busqueda, claves) => (v.startsWith("·") || sinAcentos(`${v} ${claves?.join(" ") ?? ""}`).includes(sinAcentos(busqueda)) ? 1 : 0)}>
          <CommandInput value={texto} onValueChange={setTexto} placeholder="Página, nombre, teléfono o acción" />
          <CommandList className="max-h-[min(28rem,60dvh)]">
            <CommandEmpty>{buscando ? "Buscando…" : "Nada coincide."}</CommandEmpty>
            {gente.chats.length > 0 && (
              <CommandGroup heading="Conversaciones">
                {gente.chats.map((c) => <CommandItem key={`${c.numero_id}${c.telefono}`} value={`·chat ${c.numero_id} ${c.telefono}`} onSelect={hacer(() => ir(`/chats/${c.numero_id}/${c.telefono}`))}><MessagesSquareIcon /><span className="truncate">{titulo(c.nombre)}</span><CommandShortcut className="tracking-normal tabular-nums">{telefono(c.telefono)}</CommandShortcut></CommandItem>)}
              </CommandGroup>
            )}
            {gente.contactos.length > 0 && (
              <CommandGroup heading="Contactos de Limenka">
                {gente.contactos.map((c) => <CommandItem key={c.id} value={`·contacto ${c.id}`} onSelect={hacer(() => setContacto(c))}><UserRoundIcon /><span className="truncate">{titulo(c.nombre)}</span><CommandShortcut className="tracking-normal tabular-nums">{telefono(c.telefono)}</CommandShortcut></CommandItem>)}
              </CommandGroup>
            )}
            <CommandGroup heading="Ir a">
              {AREAS.flatMap((area) => visibles(area, admin).map((l) => <CommandItem key={l.a} value={l.nombre} keywords={[area.nombre, l.palabras ?? ""]} onSelect={hacer(() => ir(l.a))}><l.icono />{l.nombre}{area.lugares.length > 1 && <CommandShortcut className="tracking-normal">{area.nombre}</CommandShortcut>}</CommandItem>))}
            </CommandGroup>
            <CommandGroup heading="Hacer">
              {edita && <CommandItem value="Crear mensajes con IA" keywords={["copy nuevo"]} onSelect={hacer(() => ir("/copys?crear=si"))}><SparklesIcon />Crear mensajes con IA</CommandItem>}
              {edita && <CommandItem value="Crear un arte" keywords={["imagen nueva"]} onSelect={hacer(() => ir("/artes/nuevo"))}><ImagePlusIcon />Crear un arte</CommandItem>}
              <CommandItem value="Cambiar a modo" keywords={["claro oscuro noche tema"]} onSelect={hacer(() => ponerApariencia({ tema: oscuro ? "claro" : "oscuro" }))}>{oscuro ? <SunIcon /> : <MoonIcon />}Cambiar a modo {oscuro ? "claro" : "oscuro"}</CommandItem>
              <CommandItem value="Salir" keywords={["cerrar sesión"]} onSelect={hacer(alSalir)}><LogOutIcon />Salir</CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
      <Cajon abierto={contacto !== undefined} titulo={titulo(visto?.nombre)} bajada={telefono(visto?.telefono ?? null)} alCerrar={() => setContacto(undefined)}>{visto && <Ficha id={visto.id} />}</Cajon>
    </>
  );
}
