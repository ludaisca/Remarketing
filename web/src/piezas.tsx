import { type ReactNode, useEffect, useRef, useState } from "react";
import { numero } from "./formato";

/** Panel lateral. Se cierra con Escape, con el botón o al tocar fuera. */
export function Cajon({ titulo, alCerrar, children }: { titulo: string; alCerrar: () => void; children: ReactNode }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const e = dialogo.current!;
    if (!e.open) e.showModal();
  }, []);
  return (
    <dialog ref={dialogo} className="ficha" aria-labelledby="t-cajon" onClose={alCerrar} onClick={(e) => { if (e.target === dialogo.current) dialogo.current.close(); }}>
      <div className="ficha-cuerpo">
        <header>
          <h2 id="t-cajon">{titulo}</h2>
          <button className="boton callado" onClick={() => dialogo.current?.close()}>Cerrar</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Paginas({ total, pagina, porPagina, alCambiar }: { total: number; pagina: number; porPagina: number; alCambiar: (p: number) => void }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (total === 0) return null;
  return (
    <div className="paginas">
      <span>{numero(total)} {total === 1 ? "registro" : "registros"}</span>
      <div>
        <button className="boton" disabled={pagina <= 1} onClick={() => alCambiar(pagina - 1)}>Anterior</button>
        <span>Página {numero(pagina)} de {numero(paginas)}</span>
        <button className="boton" disabled={pagina >= paginas} onClick={() => alCambiar(pagina + 1)}>Siguiente</button>
      </div>
    </div>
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
    <label className="campo buscador">
      <span>Buscar</span>
      <input type="search" value={texto} placeholder={pista} maxLength={100} onChange={(e) => setTexto(e.target.value)} />
    </label>
  );
}
