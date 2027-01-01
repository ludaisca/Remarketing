import { CalendarRangeIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { porcentaje } from "../envios/comun";
import { useLectura } from "../estado";
import { diaCalendario, numero, periodo } from "../formato";
import { Aviso, DescargarCsv, Pagina, Vacio } from "../piezas";
import { Enlace, ir } from "../ruta";
import { type Columna, Doble, Tabla } from "../Tabla";
import type { Semana } from "./comun";

const con = (n: number, todo: number) => <Doble arriba={numero(n)} abajo={porcentaje(n, todo)} />;
const plazo = (n: number, listos: number, cuantos: number, cerrada: boolean) => <Doble arriba={numero(n)} abajo={cerrada ? porcentaje(cuantos, listos) : "en plazo"} />;
const COLUMNAS: Columna<Semana>[] = [
  { titulo: "Semana", ver: (s) => <span className="font-medium">{periodo(s.semana, s.hasta)}</span> },
  { titulo: "Mandados", ver: (s) => numero(s.mandados), numero: true },
  { titulo: "Entregados", ver: (s) => con(s.entregados, s.mandados), numero: true },
  { titulo: "Leídos", ver: (s) => con(s.leidos, s.entregados), numero: true, desde: "md" },
  { titulo: "Respondieron", ver: (s) => con(s.respondieron, s.entregados), numero: true },
  { titulo: "Atendidas en 24 h", ver: (s) => <Doble arriba={`${numero(s.a_tiempo)} de ${numero(s.por_atender)}`} abajo={s.en_plazo ? `${numero(s.en_plazo)} en plazo` : porcentaje(s.a_tiempo, s.por_atender)} />, numero: true, desde: "sm" },
  { titulo: "Bajas", ver: (s) => con(s.bajas, s.entregados), numero: true, desde: "sm" },
  { titulo: "Cotizaron", ver: (s) => plazo(s.cotizaron, s.listos_cotizar, s.listos_cotizaron, s.cerrada_cotizar), numero: true, desde: "md" },
  { titulo: "Compraron", ver: (s) => plazo(s.compraron, s.listos_comprar, s.listos_compraron, s.cerrada_comprar), numero: true, desde: "md" },
];

/** El reporte semanal de la metodología. */
export function Semanas() {
  const { datos: d, error, cargando } = useLectura<{ datos_hasta: string | null; semanas: Semana[] }>("/resultados/semanas");
  return (
    <Pagina titulo="Por semana" fija>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground">Todo cuenta en la semana en que salió el mensaje, de lunes a domingo. «En plazo» quiere decir que el número todavía puede subir.{d?.datos_hasta && ` Datos de Limenka al ${diaCalendario(d.datos_hasta)}.`}</p>
        {d && d.semanas.length > 0 && <DescargarCsv ruta="/resultados/semanas/exportar" />}
      </div>
      {error && <Aviso tono="error">{error}</Aviso>}
      <Tabla
        nombre="Resultados por semana" columnas={COLUMNAS} filas={d?.semanas} clave={(s) => s.semana} alAbrir={(s) => () => ir(`/resultados/resumen?desde=${s.semana}&hasta=${s.hasta}`)}
        resumen={(s) => `${numero(s.respondieron)} respondieron, ${numero(s.cotizaron)} cotizaron`} lado={(s) => `${numero(s.mandados)} mandados`}
        cargando={cargando} pagina=""
        vacio={<Vacio icono={<CalendarRangeIcon />} titulo="Todavía no hay semanas que mostrar" accion={<Enlace a="/envios/hoy" className={buttonVariants({ variant: "outline" })}>Ir a Envíos</Enlace>}>Aparece una con los primeros envíos.</Vacio>}
      />
    </Pagina>
  );
}
