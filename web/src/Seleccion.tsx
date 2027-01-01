import { CalendarCheck2Icon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useEstado } from "./estado";
import { diaCalendario, sumarDias } from "./formato";
import { Aviso, Pagina, Vacio } from "./piezas";
import { Reglas } from "./Reglas";
import { Resumen } from "./Resumen";
import { Revision } from "./Revision";
import { Enlace, useRuta } from "./ruta";
import { Telefonos, VISTAS } from "./Telefonos";

export function Seleccion() {
  const { camino } = useRuta();
  const { seleccion, errorSeleccion, calculando } = useEstado();
  const parte = camino.split("/")[2] ?? "";
  const titulo = parte === "revision" ? "Revisión a mano" : parte === "reglas" ? "Reglas" : Object.hasOwn(VISTAS, parte) ? VISTAS[parte as keyof typeof VISTAS] : "Resumen";

  if (!seleccion) {
    return (
      <Pagina titulo={titulo}>
        {errorSeleccion ? <Aviso tono="error">{errorSeleccion}</Aviso> : (
          <div className="grid gap-4 sm:grid-cols-3" role="status" aria-label="Cargando">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
        )}
      </Pagina>
    );
  }
  if (parte === "reglas") return <Reglas />;
  if (parte === "revision") return <Revision id={Number(camino.split("/")[3]) || undefined} />;
  if (!seleccion.calculo) {
    return (
      <Pagina titulo={titulo}>
        <Avisos />
        {!calculando && (
          <Vacio
            className="border border-dashed" icono={<CalendarCheck2Icon />} titulo="Todavía no hay una lista"
            accion={<Enlace a="/descargas" className={buttonVariants()}>Ir a Descargas</Enlace>}
          >
            Se calcula sola cuando termina una descarga de Limenka.
          </Vacio>
        )}
      </Pagina>
    );
  }
  if (parte === "lista" || parte === "fila" || parte === "fuera") return <Telefonos key={parte} vista={parte} />;
  return <Resumen />;
}

/** Avance del cálculo vivo y avisos sobre los datos con que se hizo el último. */
export function Avisos() {
  const { seleccion, errorSeleccion, descargas, enCurso } = useEstado();
  if (!seleccion) return null;
  const { ultimoIntento: i, calculo: c, hoy } = seleccion;
  const avisos: string[] = [];
  let avance = null;
  if (i?.estado === "en_curso" || (i?.estado === "pendiente" && !seleccion.descargando)) {
    avance = (
      <div className="grid gap-2 rounded-lg border p-3 text-sm" role="status">
        <div className="flex justify-between gap-2"><span className="font-medium">Aplicando las reglas</span><span className="text-muted-foreground tabular-nums">{i.estado === "pendiente" ? "Empieza en unos segundos" : `${i.avance}%`}</span></div>
        <Progress value={i.avance} aria-label="Avance del cálculo" />
      </div>
    );
  } else if (i?.estado === "pendiente") {
    avisos.push(`Las reglas se aplicarán cuando termine la descarga en curso.${c ? " Mientras tanto ves el resultado anterior." : ""}`);
  } else {
    if (i?.estado === "fallido") avisos.push(i.error ?? "El último cálculo falló.");
    if (c && (!c.notas_desde || c.notas_desde > sumarDias(c.dia, -90))) {
      avisos.push("Faltan seguimientos de los últimos 90 días. Sin ellos la lista puede incluir a personas que un ejecutivo ya está atendiendo.");
    } else if (c && c.notas_desde! > "2022-10-31") {
      avisos.push(`Los seguimientos están descargados desde el ${diaCalendario(c.notas_desde!)}. Quien pidió no ser contactado antes de esa fecha todavía no se detecta.`);
    }
    if (c?.datos_hasta && c.datos_hasta < sumarDias(hoy, -1) && descargas && !enCurso) avisos.push(`Los datos llegan al ${diaCalendario(c.datos_hasta)}. Haz una descarga antes de usar la lista.`);
  }
  if (!errorSeleccion && !avance && avisos.length === 0) return null;
  return (
    <div className="grid gap-2">
      {errorSeleccion && <Aviso tono="error">{errorSeleccion}</Aviso>}
      {avance}
      {avisos.map((a) => <Aviso key={a} tono="ojo">{a}</Aviso>)}
    </div>
  );
}
