import { KeyRoundIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { api } from "./api";
import { useEnvio, useLectura, usePermiso } from "./estado";
import { fechaHora, nombreMes } from "./formato";
import { Aviso, Confirmar, Estado, Pagina } from "./piezas";

interface Consumo { id: number; fecha: string; uso: "copys" | "revision" | "fondo"; costo: number; usuario: string }
interface Datos { activa: boolean; tope: number; gastado: number; mes: string; consumos: Consumo[] }

const USOS = { copys: "Escribir mensajes", revision: "Segunda lectura", fondo: "Fondo para un arte" };
const dolares = (n: number, decimales = 2) => `${new Intl.NumberFormat("es-MX", { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(n)} USD`;

export function InteligenciaArtificial() {
  const { admin } = usePermiso();
  const { datos: d, error, poner } = useLectura<Datos>("/ia");
  const llave = useEnvio();
  const tope = useEnvio();
  const [preguntando, setPreguntando] = useState(false);
  if (!admin) return <Pagina titulo="Inteligencia artificial"><Aviso tono="ojo">Solo un administrador puede cambiar esto.</Aviso></Pagina>;
  if (!d) return <Pagina titulo="Inteligencia artificial">{error ? <Aviso tono="error">{error}</Aviso> : <Skeleton className="h-60 rounded-xl" role="status" aria-label="Cargando" />}</Pagina>;
  return (
    <Pagina titulo="Inteligencia artificial">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle><h2>Llave de Google</h2></CardTitle>
            <CardDescription>Una sola sirve para escribir mensajes y para hacer los fondos de los artes.</CardDescription>
          </CardHeader>
          <form
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget;
              void llave.hacer(async () => { poner(await api("/ia/llave", { metodo: "PUT", cuerpo: { llave: new FormData(f).get("llave") } })); f.reset(); toast.success("Llave guardada"); });
            }}
          >
            <CardContent className="grid gap-4">
              <div><Estado tono={d.activa ? "bien" : "ojo"}>{d.activa ? "Conectada" : "Falta la llave"}</Estado></div>
              <Field>
                <FieldLabel htmlFor="llave">{d.activa ? "Cambiar la llave" : "Llave (API key)"}</FieldLabel>
                <Input id="llave" name="llave" type="password" required autoComplete="off" />
                <FieldDescription>Se crea en <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio</a>, en un proyecto con facturación activa. Se guarda cifrada y no se vuelve a mostrar.</FieldDescription>
              </Field>
              {llave.error && <Aviso tono="error">{llave.error}</Aviso>}
            </CardContent>
            <CardFooter className="gap-2">
              <Button type="submit" disabled={llave.ocupado}>{llave.ocupado ? <Spinner data-icon="inline-start" /> : <KeyRoundIcon data-icon="inline-start" />}{llave.ocupado ? "Comprobando…" : "Comprobar y guardar"}</Button>
              {d.activa && <Button type="button" variant="ghost" onClick={() => setPreguntando(true)}>Quitar</Button>}
            </CardFooter>
          </form>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle><h2>Gasto de {nombreMes(d.mes).toLowerCase()}</h2></CardTitle>
            <CardDescription>Al llegar al tope la IA se detiene hasta el mes siguiente.</CardDescription>
          </CardHeader>
          <form
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Number(new FormData(e.currentTarget).get("tope"));
              void tope.hacer(async () => { poner(await api("/ia/tope", { metodo: "PUT", cuerpo: { tope: v } })); toast.success("Tope guardado"); });
            }}
          >
            <CardContent className="grid gap-4">
              <div className="text-2xl font-medium tabular-nums">{dolares(d.gastado)}<span className="text-sm font-normal text-muted-foreground"> de {dolares(d.tope)}</span></div>
              <Progress value={d.tope ? Math.min(100, (d.gastado / d.tope) * 100) : 100} aria-label="Gasto del mes" />
              <Field><FieldLabel htmlFor="tope">Tope del mes, en dólares</FieldLabel><Input key={d.tope} id="tope" name="tope" type="number" min={0} max={10000} step="0.01" required defaultValue={d.tope} className="max-w-40 tabular-nums" /></Field>
              <p className="text-sm text-muted-foreground">Cada encargo de tres mensajes cuesta unos 5 centavos de dólar y cada fondo, otros 5. El cálculo es nuestro: la cuenta exacta está en Google.</p>
              {tope.error && <Aviso tono="error">{tope.error}</Aviso>}
            </CardContent>
            <CardFooter><Button type="submit" variant="outline" disabled={tope.ocupado}>Guardar tope</Button></CardFooter>
          </form>
        </Card>
      </div>
      {d.consumos.length > 0 && (
        <section className="grid gap-2">
          <h2 className="font-medium">Últimos usos</h2>
          <ul className="divide-y rounded-lg border text-sm">
            {d.consumos.map((c) => <li key={c.id} className="flex items-center gap-3 px-3 py-2"><span className="min-w-0 flex-1 truncate">{USOS[c.uso]}<span className="text-muted-foreground"> · {c.usuario}</span></span><span className="text-muted-foreground tabular-nums">{fechaHora(c.fecha)}</span><span className="w-24 text-right tabular-nums">{dolares(c.costo, 3)}</span></li>)}
          </ul>
        </section>
      )}
      <Confirmar abierto={preguntando} titulo="¿Quitar la llave?" accion="Quitar" peligro alCerrar={() => setPreguntando(false)} alConfirmar={() => void llave.hacer(async () => poner(await api("/ia/llave", { metodo: "DELETE" })))}>
        Se deja de poder crear mensajes y fondos con IA. Lo que ya está hecho se conserva.
      </Confirmar>
    </Pagina>
  );
}
