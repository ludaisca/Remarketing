import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type Ajustes, api } from "./api";
import { mensajeDe, useEstado, usePermiso } from "./estado";
import { Aviso, Elegir, Pagina } from "./piezas";
import { Avisos } from "./Seleccion";

// "no" es el valor nulo: la regla se respeta siempre, o los leads antiguos no se separan.
const RESPETAR: [string, string][] = [["no", "Siempre"], ["24", "Por 24 meses"], ["12", "Por 12 meses"], ["6", "Por 6 meses"], ["0", "No tomarlo en cuenta"]];
const ANTIGUOS: [string, string][] = [["no", "En su turno, como la metodología"], ["12", "Al final, si tienen más de 12 meses"], ["24", "Al final, si tienen más de 24 meses"], ["36", "Al final, si tienen más de 36 meses"]];
const FIJAS: [string, string[]][] = [
  ["Teléfono", [
    "Es la única llave: junta los registros de todas las esferas. El nombre no se usa.",
    "Se quita 52 o 521 y quedan 10 dígitos. Si el principal no sirve, se usa el alterno.",
    "Quedan fuera los que no existen y los inventados, como 5555555555 o 5512345678.",
  ]],
  ["Espera sin seguimiento de una persona", [
    "Leads y oportunidades, 30 días. Clientes, 90 días.",
    "Una plantilla del ejecutivo detiene 15 días. Un mensaje de campaña, 30. Si WhatsApp no pudo entregarlo, se vuelve a intentar a los 7 días.",
    "Un registro o una cotización nueva detiene 30 días. Si es cliente y nunca tuvo seguimiento, 90.",
    "Los avisos automáticos de Limenka no cuentan, aunque digan “Seguimiento automático”.",
  ]],
  ["Exclusiones", [
    "Pidió no ser contactado, respondió BAJA o bloqueó al ejecutivo: para siempre.",
    "No es del ramo, según su perfil o una nota. Quien cotizó después sí entra.",
    "Lead en fase Inactivo.",
    "Pedido o demo en curso, y compras o demos de los últimos 90 días.",
    "Equipo que no está en el plan.",
  ]],
  ["Orden", [
    "Oportunidades, clientes y leads de prioridad 1; después, lo mismo en prioridad 2.",
    "Dentro de cada grupo, primero lo más reciente. Los montos cotizados no se usan.",
  ]],
];

const aTexto = (n: number | null) => (n === null ? "no" : String(n));
const aNumero = (t: string) => (t === "no" ? null : Number(t));
const igual = (a: Ajustes, b: Ajustes) =>
  a.por_dia === b.por_dia && a.meses_ya_compro === b.meses_ya_compro && a.meses_no_interesa === b.meses_no_interesa && a.meses_lead_viejo === b.meses_lead_viejo
  && a.enfoque.length === b.enfoque.length && a.enfoque.every((f) => b.enfoque.includes(f));

export function Reglas() {
  const { seleccion, refrescarSeleccion } = useEstado();
  const { ajustes, familias } = seleccion!;
  const [v, setV] = useState(ajustes);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const cambiar = (c: Partial<Ajustes>) => setV({ ...v, ...c });
  const sinCambios = igual(v, ajustes);
  const { admin } = usePermiso();

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      await api("/seleccion/ajustes", { metodo: "PUT", cuerpo: v });
      await refrescarSeleccion();
      toast.success("Reglas guardadas. La lista se está recalculando.");
    } catch (x) {
      setError(mensajeDe(x, "No se pudo guardar."));
    } finally {
      setGuardando(false);
    }
  }

  const meses = (clave: "meses_ya_compro" | "meses_no_interesa" | "meses_lead_viejo", etiqueta: string, valores: [string, string][], ayuda?: string) => {
    const valor = aTexto(v[clave]);
    return (
      <Field>
        <FieldLabel htmlFor={clave}>{etiqueta}</FieldLabel>
        <Elegir id={clave} valor={valor} valores={valores.some(([x]) => x === valor) ? valores : [[valor, `${valor} meses`], ...valores]} alCambiar={(x) => cambiar({ [clave]: aNumero(x) })} />
        {ayuda && <FieldDescription>{ayuda}</FieldDescription>}
      </Field>
    );
  };

  return (
    <Pagina titulo="Reglas">
      <Avisos />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <form className="contents" onSubmit={(e) => void guardar(e)}>
            <CardHeader>
              <CardTitle><h2>Lo que puedes cambiar</h2></CardTitle>
              <CardDescription>{admin ? "Al guardar, la lista se vuelve a calcular." : "Solo un administrador puede guardar cambios."}</CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="por_dia">Teléfonos por día hábil</FieldLabel>
                  <Input id="por_dia" type="number" min={50} max={5000} required value={v.por_dia || ""} onChange={(e) => cambiar({ por_dia: Number(e.target.value) })} />
                </Field>
                {meses("meses_ya_compro", "Excluir a quien dijo que ya compró", RESPETAR)}
                {meses("meses_no_interesa", "Excluir a quien dijo que no le interesa", RESPETAR, "En los dos casos, quien volvió a cotizar o a registrarse después sí entra.")}
                {meses("meses_lead_viejo", "Leads antiguos", ANTIGUOS, "Si van al final, las oportunidades de prioridad 2 (colposcopio, electrocirugía, monitor y electrocardiógrafo) salen antes que ellos.")}
                <FieldSet>
                  <FieldLegend variant="label">Equipos que salen primero</FieldLegend>
                  <ToggleGroup multiple variant="outline" size="sm" className="w-full flex-wrap" value={v.enfoque} onValueChange={(x) => cambiar({ enfoque: familias.filter((f) => x.includes(f)) })}>
                    {familias.map((f) => <ToggleGroupItem key={f} value={f} className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">{f}</ToggleGroupItem>)}
                  </ToggleGroup>
                  <FieldDescription>Cambia el orden, no el total del día. Las demás reglas se respetan igual.</FieldDescription>
                </FieldSet>
                {error && <Aviso tono="error">{error}</Aviso>}
              </FieldGroup>
            </CardContent>
            <CardFooter className="gap-2">
              <Button type="submit" disabled={guardando || sinCambios || !admin}>{guardando && <Spinner data-icon="inline-start" />}{guardando ? "Guardando…" : "Guardar y recalcular"}</Button>
              {!sinCambios && !guardando && <Button type="button" variant="ghost" onClick={() => setV(ajustes)}>Descartar cambios</Button>}
            </CardFooter>
          </form>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle><h2>Reglas fijas de la metodología</h2></CardTitle>
            <CardDescription>Se aplican siempre y no se cambian desde aquí.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            {FIJAS.map(([titulo, reglas]) => (
              <section key={titulo} className="grid gap-1.5">
                <h3 className="font-medium">{titulo}</h3>
                <ul className="grid list-disc gap-1 pl-4 text-muted-foreground marker:text-border">{reglas.map((x) => <li key={x}>{x}</li>)}</ul>
              </section>
            ))}
          </CardContent>
        </Card>
      </div>
    </Pagina>
  );
}
