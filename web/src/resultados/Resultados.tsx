import { useEffect } from "react";
import { ir, useRuta } from "../ruta";
import { Comparar } from "./Comparar";
import { Resumen } from "./Resumen";
import { Semanas } from "./Semanas";

export function Resultados() {
  const parte = useRuta().camino.split("/")[2] ?? "";
  useEffect(() => {
    if (!parte) ir("/resultados/resumen", true);
  }, [parte]);
  return parte === "comparar" ? <Comparar /> : parte === "semanas" ? <Semanas /> : <Resumen />;
}
