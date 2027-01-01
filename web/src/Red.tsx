import { RotateCwIcon, TriangleAlertIcon } from "lucide-react";
import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Vacio } from "./piezas";
import { useRuta } from "./ruta";

/**
 * Si una página truena, se dice en su lugar y el menú sigue sirviendo. Sin esto,
 * React quita la app entera y deja la ventana vacía.
 */
export function Red({ children }: { children: ReactNode }) {
  return <Atrapa camino={useRuta().camino}>{children}</Atrapa>;
}

class Atrapa extends Component<{ camino: string; children: ReactNode }, { fallo: boolean }> {
  override state = { fallo: false };
  static getDerivedStateFromError() {
    return { fallo: true };
  }
  override componentDidUpdate(antes: { camino: string }) {
    // Al ir a otra página se vuelve a intentar.
    if (this.state.fallo && antes.camino !== this.props.camino) this.setState({ fallo: false });
  }
  override render() {
    if (!this.state.fallo) return this.props.children;
    return (
      <div role="alert" className="flex flex-1 items-center justify-center p-4">
        <Vacio icono={<TriangleAlertIcon />} titulo="Esta página no se pudo mostrar" accion={<Button onClick={() => location.reload()}><RotateCwIcon data-icon="inline-start" />Recargar</Button>}>
          Lo que ya estaba guardado no se perdió. Puedes recargarla o ir a otra desde el menú.
        </Vacio>
      </div>
    );
  }
}
