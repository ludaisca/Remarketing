import { useEffect } from "react";
import { ir, useRuta } from "../ruta";
import { Historial } from "./Historial";
import { Hoy } from "./Hoy";
import { Mensajes } from "./Mensajes";

export function Envios() {
  const parte = useRuta().camino.split("/")[2] ?? "";
  useEffect(() => {
    if (!parte) ir("/envios/hoy", true);
  }, [parte]);
  return parte === "mensajes" ? <Mensajes /> : parte === "historial" ? <Historial /> : <Hoy />;
}
