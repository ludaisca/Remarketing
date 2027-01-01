import { PlusIcon, TagsIcon } from "lucide-react";
import { cn } from "cn";
import { useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "./api";
import { type Etiqueta, Marca, TONOS } from "./chats/comun";
import { useEnvio, useLectura, usePermiso } from "./estado";
import { cuantos } from "./formato";
import { Aviso, Confirmar, Pagina, useUltimo, Vacio, Ventana } from "./piezas";
import { Enlace } from "./ruta";

const COLORES = ["Rojo", "Naranja", "Verde limón", "Verde", "Turquesa", "Azul", "Morado", "Rosa"];

export function Etiquetas() {
  const { edita } = usePermiso();
  const { datos, error, poner } = useLectura<{ etiquetas: Etiqueta[] }>("/etiquetas");
  const [elegida, setElegida] = useState<Etiqueta | "nueva">();
  const vista = useUltimo(elegida);
  return (
    <Pagina titulo="Etiquetas" angosta acciones={edita && <Button onClick={() => setElegida("nueva")}><PlusIcon data-icon="inline-start" />Nueva etiqueta</Button>}>
      <p className="text-sm text-muted-foreground">Sirven para separar a la gente como tú trabajas: quién pidió visita, quién espera cotización. Siguen a la persona aunque escriba a otro número.</p>
      {error && <Aviso tono="error">{error}</Aviso>}
      {!datos && !error && <Skeleton className="h-40 rounded-xl" role="status" aria-label="Cargando" />}
      {datos?.etiquetas.length === 0 && <Vacio icono={<TagsIcon />} titulo="Todavía no hay etiquetas">También se pueden crear desde una conversación.</Vacio>}
      {datos && datos.etiquetas.length > 0 && (
        <ul className="divide-y rounded-xl border bg-card">
          {datos.etiquetas.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-3 py-(--fila)">
              <span className="min-w-0 flex-1"><Marca e={e} /></span>
              <Enlace a={`/chats?etiqueta=${e.id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>{cuantos(e.personas, "persona", "personas")}</Enlace>
              {edita && <Button variant="outline" size="sm" onClick={() => setElegida(e)}>Cambiar</Button>}
            </li>
          ))}
        </ul>
      )}
      {vista && <Forma key={vista === "nueva" ? `nueva${datos?.etiquetas.length}` : vista.id} abierta={elegida !== undefined} e={vista === "nueva" ? undefined : vista} sugerido={(datos?.etiquetas.length ?? 0) % 8} alGuardar={poner} alCerrar={() => setElegida(undefined)} />}
    </Pagina>
  );
}

function Forma({ abierta, e, sugerido, alGuardar, alCerrar }: { abierta: boolean; e: Etiqueta | undefined; sugerido: number; alGuardar: (d: { etiquetas: Etiqueta[] }) => void; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const [tono, setTono] = useState(e?.tono ?? sugerido);
  const [nombre, setNombre] = useState(e?.nombre ?? "");
  const [borrando, setBorrando] = useState(false);
  const mandar = async (metodo: string, cuerpo?: object) => {
    if (!(await hacer(async () => alGuardar(await api(e ? `/etiquetas/${e.id}` : "/etiquetas", { metodo, cuerpo }))))) return;
    toast.success(metodo === "DELETE" ? "Etiqueta borrada" : "Etiqueta guardada");
    alCerrar();
  };
  return (
    <>
      <Ventana abierta={abierta} titulo={e ? "Cambiar etiqueta" : "Nueva etiqueta"} accion="Guardar" ocupado={ocupado} error={error} alGuardar={() => void mandar(e ? "PUT" : "POST", { nombre, tono })} alCerrar={alCerrar}>
        <FieldGroup>
          <Field><FieldLabel htmlFor="e-nombre">Nombre</FieldLabel><Input id="e-nombre" value={nombre} onChange={(x) => setNombre(x.target.value)} required maxLength={30} autoComplete="off" /></Field>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Color</legend>
            <div className="flex flex-wrap gap-2">
              {COLORES.map((c, i) => <label key={c} title={c} className={cn(TONOS[i], "relative flex size-9 cursor-pointer items-center justify-center rounded-full border-2 border-transparent has-checked:border-foreground/70 has-focus-visible:ring-3 has-focus-visible:ring-ring/50")}><input type="radio" name="tono" className="sr-only" aria-label={c} checked={tono === i} onChange={() => setTono(i)} /><span aria-hidden className="size-6 rounded-full bg-(--tono)" /></label>)}
            </div>
          </fieldset>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">Se verá así: <Marca e={{ nombre: nombre.trim() || "Etiqueta", tono }} /></div>
          {e && <Button type="button" variant="destructive" className="justify-self-start self-start" disabled={ocupado} onClick={() => setBorrando(true)}>Borrar etiqueta</Button>}
        </FieldGroup>
      </Ventana>
      <Confirmar abierto={borrando} titulo={`¿Borrar «${e?.nombre}»?`} accion="Borrar" peligro alConfirmar={() => void mandar("DELETE")} alCerrar={() => setBorrando(false)}>
        {e?.personas ? `Se le quita a ${cuantos(e.personas, "persona", "personas")}. Las conversaciones no se borran.` : "Nadie la tiene puesta."}
      </Confirmar>
    </>
  );
}
