import { CalendarIcon } from "lucide-react";
import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { es } from "react-day-picker/locale/es";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { diaCalendario, periodo, sumarDias } from "./formato";
import { BotonFiltro } from "./piezas";

// El calendario trabaja con fechas locales; la app, con días de calendario ("2026-12-30").
const aFecha = (dia: string) => new Date(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)));
const aDia = (f: Date) => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
const PRIMER_MES = new Date(2019, 0);

export function CampoFecha({ id, valor, max, alCambiar }: { id: string; valor: string; max: string; alCambiar: (dia: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger render={<Button id={id} variant="outline" className="w-full justify-between font-normal" />}>
        {diaCalendario(valor)}<CalendarIcon data-icon="inline-end" className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single" required locale={es} captionLayout="dropdown" startMonth={PRIMER_MES} endMonth={aFecha(max)} disabled={{ after: aFecha(max) }}
          defaultMonth={aFecha(valor)} selected={aFecha(valor)}
          onSelect={(f) => { alCambiar(aDia(f)); setAbierto(false); }}
        />
      </PopoverContent>
    </Popover>
  );
}

export function FiltroFechas({ titulo, desde, hasta, hoy, alCambiar }: { titulo: string; desde: string; hasta: string; hoy: string; alCambiar: (desde: string | null, hasta: string | null) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [rango, setRango] = useState<DateRange>();
  const abrir = (a: boolean) => {
    if (a) setRango(desde || hasta ? { from: desde ? aFecha(desde) : undefined, to: hasta ? aFecha(hasta) : undefined } : undefined);
    setAbierto(a);
  };
  const aplicar = (d: string | null, h: string | null) => {
    setAbierto(false);
    alCambiar(d, h);
  };
  const frecuentes: [string, string][] = [["Hoy", hoy], ["7 días", sumarDias(hoy, -6)], ["30 días", sumarDias(hoy, -29)], ["90 días", sumarDias(hoy, -89)], ["Este año", `${hoy.slice(0, 4)}-01-01`]];
  const elegido = desde && hasta ? periodo(desde, hasta) : desde ? `desde ${diaCalendario(desde)}` : hasta ? `hasta ${diaCalendario(hasta)}` : undefined;
  return (
    <Popover open={abierto} onOpenChange={abrir}>
      <BotonFiltro titulo={titulo} elegido={elegido} />
      <PopoverContent align="start" className="w-auto gap-0 p-0">
        <div className="flex max-w-72 flex-wrap gap-1 border-b p-2">
          {frecuentes.map(([t, d]) => <Button key={t} variant="secondary" size="xs" onClick={() => aplicar(d, hoy)}>{t}</Button>)}
        </div>
        <Calendar
          mode="range" locale={es} captionLayout="dropdown" startMonth={PRIMER_MES} endMonth={aFecha(hoy)} disabled={{ after: aFecha(hoy) }}
          defaultMonth={aFecha(desde || hasta || hoy)} selected={rango} onSelect={setRango} className="mx-auto"
        />
        <div className="flex justify-end gap-2 border-t p-2">
          {elegido && <Button variant="ghost" size="sm" onClick={() => aplicar(null, null)}>Quitar</Button>}
          <Button size="sm" disabled={!rango?.from} onClick={() => aplicar(aDia(rango!.from!), aDia(rango!.to ?? rango!.from!))}>Aplicar</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
