import { CheckIcon, RotateCcwIcon, Volume2Icon } from "lucide-react";
import { cn } from "cn";
import { type CSSProperties, type ReactNode, useId } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { ACENTOS, type Apariencia, DE_FABRICA, esOscuro, ponerApariencia, useApariencia, variables } from "./apariencia";
import { EtiquetaNivel } from "./chats/comun";
import { enCss, paraClaro, paraOscuro } from "./color";
import { Pagina } from "./piezas";
import { sonar } from "./sonido";

/** Todo se ve al instante y se guarda en la cuenta de cada quien. */
export function Personalizacion() {
  const a = useApariencia();
  const oscuro = esOscuro(a);
  const muestra = (h: number, v: number) => enCss(oscuro ? paraOscuro(h, v) : paraClaro(h, v));
  const preparado = ACENTOS.some(([, h, v]) => h === a.acento && v === a.viveza);
  const igual = (Object.keys(DE_FABRICA) as (keyof Apariencia)[]).every((k) => a[k] === DE_FABRICA[k]);
  return (
    <Pagina titulo="Personalización" acciones={!igual && <Button variant="outline" onClick={() => ponerApariencia(DE_FABRICA)}><RotateCcwIcon data-icon="inline-start" />Volver a lo de fábrica</Button>}>
      <p className="text-sm text-muted-foreground">Es solo para ti y te sigue en cualquier aparato donde entres.</p>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-4">
          <Tarjeta titulo="Color" bajada="Todos los tonos se ajustan solos para que el texto se lea bien.">
            <fieldset className="grid gap-3">
              <legend className="mb-3 text-sm font-medium">Color principal</legend>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {ACENTOS.map(([nombre, h, v]) => {
                  const puesto = h === a.acento && v === a.viveza;
                  return (
                    <label key={nombre} className="relative grid cursor-pointer justify-items-center gap-1.5 rounded-lg py-2 text-xs text-muted-foreground hover:bg-muted has-checked:font-medium has-checked:text-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
                      <input type="radio" name="acento" className="sr-only" checked={puesto} onChange={() => ponerApariencia({ acento: h, viveza: v })} />
                      <span aria-hidden className={cn("flex size-9 items-center justify-center rounded-full ring-offset-2 ring-offset-card", puesto && "ring-2 ring-foreground/70")} style={{ backgroundColor: muestra(h, v) }}>{puesto && <CheckIcon className="size-4 text-primary-foreground" />}</span>
                      {nombre}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <Deslizador titulo={preparado ? "Otro tono" : "Tu tono"} valor={a.acento} maximo={359} alCambiar={(acento) => ponerApariencia({ acento, viveza: Math.max(a.viveza, 30) })} fondo={`linear-gradient(to right, ${Array.from({ length: 13 }, (_, i) => muestra(Math.min(359, i * 30), 100)).join(", ")})`} />
              <Deslizador titulo="Intensidad" valor={a.viveza} maximo={100} alCambiar={(viveza) => ponerApariencia({ viveza })} fondo={`linear-gradient(to right, ${[0, 50, 100].map((v) => muestra(a.acento, v)).join(", ")})`} />
            </div>
            <Opciones
              titulo="Claro u oscuro" valor={a.tema} alElegir={(tema) => ponerApariencia({ tema })} columnas="grid-cols-3"
              opciones={[["claro", "Claro", <Miniatura a={a} modo="claro" />], ["oscuro", "Oscuro", <Miniatura a={a} modo="oscuro" />], ["sistema", "Automático", <span className="relative block"><Miniatura a={a} modo="claro" /><span className="absolute inset-0 [clip-path:polygon(100%_0,0_100%,100%_100%)]"><Miniatura a={a} modo="oscuro" /></span></span>]]}
            />
            <Opciones
              titulo="Tono de los fondos" valor={a.fondo} alElegir={(fondo) => ponerApariencia({ fondo })} columnas="grid-cols-2 sm:grid-cols-4"
              opciones={[["acento", "Del color principal"], ["neutro", "Gris puro"], ["calido", "Cálido"], ["frio", "Frío"]]}
            />
          </Tarjeta>
          <Tarjeta titulo="Forma y tamaño">
            <Opciones
              titulo="Tamaño de la letra" valor={a.letra} alElegir={(letra) => ponerApariencia({ letra })} columnas="grid-cols-3"
              opciones={[["chica", "Chica", <Letra px={15} />], ["normal", "Normal", <Letra px={19} />], ["grande", "Grande", <Letra px={24} />]]}
            />
            <Opciones
              titulo="Espacio entre las cosas" valor={a.espacio} alElegir={(espacio) => ponerApariencia({ espacio })} columnas="grid-cols-3"
              opciones={[["compacto", "Compacto", <Renglones alto={3} />], ["normal", "Normal", <Renglones alto={6} />], ["amplio", "Amplio", <Renglones alto={9} />]]}
            />
            <Opciones
              titulo="Esquinas" valor={a.esquinas} alElegir={(esquinas) => ponerApariencia({ esquinas })} columnas="grid-cols-3"
              opciones={[["rectas", "Rectas", <Esquina radio="3px" />], ["normales", "Normales", <Esquina radio="10px" />], ["redondas", "Redondas", <Esquina radio="18px" />]]}
            />
          </Tarjeta>
          <Tarjeta titulo="Chats y funcionamiento">
            <Opciones
              titulo="Fondo de las conversaciones" valor={a.chat} alElegir={(chat) => ponerApariencia({ chat })} columnas="grid-cols-3"
              opciones={([["puntos", "Con puntos"], ["liso", "Liso"], ["acento", "Con color"]] as const).map(([v, n]) => [v, n, <span data-chat={v} className="block"><span aria-hidden className="fondo-chat block h-10 rounded-md border" /></span>])}
            />
            <Opciones
              titulo="Al abrir la app, ir a" valor={a.inicio} alElegir={(inicio) => ponerApariencia({ inicio })} columnas="grid-cols-2 sm:grid-cols-4"
              opciones={[["/", "Inicio"], ["/chats", "Chats"], ["/seleccion/lista", "Lista del día"], ["/copys", "Copys"]]}
            />
            <Interruptor titulo="Sonido al llegar un mensaje" bajada="Suena mientras la app esté abierta." valor={a.sonido} alCambiar={(sonido) => { ponerApariencia({ sonido }); if (sonido) sonar(); }}>
              {a.sonido && <Button variant="ghost" size="sm" onClick={sonar}><Volume2Icon data-icon="inline-start" />Probar</Button>}
            </Interruptor>
            <Interruptor titulo="Animaciones" bajada="Apágalas si te distraen o si el equipo va lento." valor={a.movimiento} alCambiar={(movimiento) => ponerApariencia({ movimiento })} />
          </Tarjeta>
        </div>
        <Ejemplo />
      </div>
    </Pagina>
  );
}

const Tarjeta = ({ titulo, bajada, children }: { titulo: string; bajada?: string; children: ReactNode }) => (
  <Card><CardHeader><CardTitle><h2>{titulo}</h2></CardTitle>{bajada && <CardDescription>{bajada}</CardDescription>}</CardHeader><CardContent className="grid gap-6">{children}</CardContent></Card>
);

function Opciones<T extends string>({ titulo, valor, opciones, columnas, alElegir }: { titulo: string; valor: T; opciones: (readonly [valor: T, nombre: string, dibujo?: ReactNode])[]; columnas: string; alElegir: (v: T) => void }) {
  const nombre = useId();
  return (
    <fieldset>
      <legend className="mb-2.5 text-sm font-medium">{titulo}</legend>
      <div className={cn("grid gap-2", columnas)}>
        {opciones.map(([v, n, dibujo]) => (
          <label key={v} className="relative grid min-h-(--alto) cursor-pointer content-center gap-2 rounded-lg border bg-card p-2 text-center text-sm hover:bg-muted has-checked:border-primary has-checked:bg-primary/8 has-checked:font-medium has-checked:ring-1 has-checked:ring-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
            <input type="radio" name={nombre} className="sr-only" checked={v === valor} onChange={() => alElegir(v)} />
            {dibujo}<span>{n}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Deslizador({ titulo, valor, maximo, fondo, alCambiar }: { titulo: string; valor: number; maximo: number; fondo: string; alCambiar: (v: number) => void }) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-medium">{titulo}</label>
      <input
        id={id} type="range" min={0} max={maximo} value={valor} onChange={(e) => alCambiar(Number(e.target.value))} style={{ "--fondo": fondo } as CSSProperties}
        className="h-7 w-full cursor-pointer appearance-none rounded-full bg-transparent outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-moz-range-thumb]:size-6 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-3 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-primary [&::-moz-range-thumb]:shadow-md [&::-moz-range-track]:h-3 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:[background:var(--fondo)] [&::-webkit-slider-runnable-track]:h-3 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:[background:var(--fondo)] [&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:size-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-3 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:shadow-md"
      />
    </div>
  );
}

function Interruptor({ titulo, bajada, valor, alCambiar, children }: { titulo: string; bajada: string; valor: boolean; alCambiar: (v: boolean) => void; children?: ReactNode }) {
  const id = useId();
  return <Field orientation="horizontal"><FieldContent><FieldLabel htmlFor={id}>{titulo}</FieldLabel><FieldDescription>{bajada}</FieldDescription></FieldContent>{children}<Switch id={id} checked={valor} onCheckedChange={alCambiar} /></Field>;
}

const Letra = ({ px }: { px: number }) => <span aria-hidden className="flex h-10 items-center justify-center font-medium" style={{ fontSize: px }}>Aa</span>;
const Renglones = ({ alto }: { alto: number }) => <span aria-hidden className="flex h-10 flex-col justify-center" style={{ gap: alto }}>{[1, 2, 3].map((i) => <span key={i} className="mx-auto h-1 w-10 rounded-full bg-muted-foreground/45" />)}</span>;
const Esquina = ({ radio }: { radio: string }) => <span aria-hidden className="mx-auto block h-10 w-14 border-2 border-muted-foreground/50 bg-muted" style={{ borderRadius: radio }} />;

/** La app en chiquito, con los colores de cada modo. */
function Miniatura({ a, modo }: { a: Apariencia; modo: "claro" | "oscuro" }) {
  return (
    <span aria-hidden className={cn("flex h-16 overflow-hidden rounded-md border [background:var(--sidebar)]", modo === "oscuro" ? "dark" : "modo-claro")} style={variables(a) as CSSProperties}>
      <span className="flex w-1/4 flex-col gap-1.5 p-1.5"><span className="h-1.5 rounded-full bg-primary" /><span className="h-1.5 rounded-full bg-muted-foreground/40" /><span className="h-1.5 rounded-full bg-muted-foreground/40" /></span>
      <span className="my-1 mr-1 flex flex-1 flex-col gap-1.5 rounded-sm bg-background p-1.5"><span className="h-1.5 w-2/3 rounded-full bg-foreground/80" /><span className="flex-1 rounded-sm border bg-card" /><span className="ml-auto h-2.5 w-1/3 rounded-sm bg-primary" /></span>
    </span>
  );
}

const Ejemplo = () => (
  <Card aria-hidden className="sticky top-0 gap-0 py-0 max-lg:hidden">
    <div className="flex items-center gap-2.5 border-b p-3"><span className="flex size-9 items-center justify-center rounded-full bg-primary/12 text-sm font-semibold text-primary">LM</span><span className="min-w-0 flex-1 leading-tight"><span className="block font-medium">Laura Méndez</span><span className="text-xs text-muted-foreground">55 1234 5678</span></span><EtiquetaNivel nivel="prioridad" /></div>
    <div className="fondo-chat grid gap-2 p-3">
      <span className="justify-self-start rounded-2xl rounded-tl-md bg-card px-3 py-2 shadow-xs">Hola, ¿sigue disponible el ultrasonido?</span>
      <span className="justify-self-end rounded-2xl rounded-tr-md bg-[color-mix(in_oklab,var(--primary)_16%,var(--card))] px-3 py-2 shadow-xs">Sí. ¿Para qué especialidad lo busca?</span>
    </div>
    <div className="grid gap-3 border-t p-3">
      <span className="flex h-(--alto) items-center rounded-lg border border-input bg-card px-3 text-muted-foreground">Escribe un mensaje</span>
      <span className="flex gap-2"><span className="flex h-(--alto) items-center rounded-lg bg-primary px-3 font-medium text-primary-foreground">Enviar</span><span className="flex h-(--alto) items-center rounded-lg border border-input bg-card px-3 font-medium">Proponer</span></span>
    </div>
  </Card>
);
