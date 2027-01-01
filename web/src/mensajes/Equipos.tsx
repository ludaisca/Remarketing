import { PackagePlusIcon, PencilIcon, PlusIcon, StethoscopeIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { enDinero, promocionVigente } from "../../../servidor/copys/revisar";
import { api } from "../api";
import { useEnvio, useLectura, usePermiso } from "../estado";
import { cuantos, diaCalendario, frase } from "../formato";
import { Aviso, Elegir, Estado, Pagina, useUltimo, Vacio, Ventana } from "../piezas";
import { type Empresa, type Equipo, Foto, SubirImagen } from "./comun";

interface Lista { hoy: string; familias: string[]; equipos: Equipo[] }

export function Equipos() {
  const { edita } = usePermiso();
  const equipos = useLectura<Lista>("/equipos");
  const empresas = useLectura<{ empresas: Empresa[] }>("/empresas");
  const [equipo, setEquipo] = useState<Equipo | "nuevo">();
  const [empresa, setEmpresa] = useState<Empresa | "nueva">();
  const visto = useUltimo(equipo);
  const vista = useUltimo(empresa);
  const error = equipos.error || empresas.error;
  const d = equipos.datos;
  return (
    <Pagina titulo="Equipos" acciones={edita && <Button onClick={() => setEquipo("nuevo")}><PackagePlusIcon data-icon="inline-start" />Nuevo equipo</Button>}>
      {error && <Aviso tono="error">{error}</Aviso>}
      <p className="max-w-3xl text-sm text-muted-foreground">Lo que se promueve. Los mensajes y los artes solo pueden decir lo que está aquí: si un precio cambia o una promoción vence, los que la mencionan se marcan solos.</p>
      {!d && !error && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Cargando"><Skeleton className="h-64 rounded-xl" /><Skeleton className="h-64 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>}
      {d?.equipos.length === 0 && (
        <Vacio className="border border-dashed" icono={<StethoscopeIcon />} titulo="Todavía no hay equipos" accion={edita && <Button onClick={() => setEquipo("nuevo")}>Agregar el primero</Button>}>
          Empieza con los dos o tres que más se van a promover. Con nombre, precio y una foto sobre fondo blanco basta.
        </Vacio>
      )}
      {d && d.equipos.length > 0 && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{d.equipos.map((e) => <Tarjeta key={e.id} e={e} hoy={d.hoy} alAbrir={() => setEquipo(e)} />)}</div>}

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Empresas</h2>
          {edita && <Button variant="outline" onClick={() => setEmpresa("nueva")}><PlusIcon data-icon="inline-start" />Agregar empresa</Button>}
        </div>
        <p className="text-sm text-muted-foreground">Quién firma el mensaje. El logo y el color se usan en los artes.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {empresas.datos?.empresas.map((m) => (
            <Card key={m.id} size="sm">
              <CardContent className="flex items-center gap-3">
                {m.logo ? <Foto id={m.logo} alt="" className="h-10 w-20 rounded border p-1" /> : <span aria-hidden className="flex h-10 w-20 items-center justify-center rounded border text-xs text-muted-foreground">Sin logo</span>}
                <span aria-hidden className="size-4 shrink-0 rounded-full border" style={{ background: m.color }} />
                <span className="min-w-0 flex-1 truncate font-medium">{m.nombre}</span>
                {edita && <Button variant="ghost" size="icon-sm" aria-label={`Editar ${m.nombre}`} title="Editar" onClick={() => setEmpresa(m)}><PencilIcon /></Button>}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
      {visto && d && <FormaEquipo key={visto === "nuevo" ? `n${d.equipos.length}` : `${visto.id}${visto.actualizado_en}`} abierta={equipo !== undefined} e={visto === "nuevo" ? undefined : visto} familias={d.familias} alGuardar={equipos.poner} alCerrar={() => setEquipo(undefined)} />}
      {vista && <FormaEmpresa key={vista === "nueva" ? `n${empresas.datos?.empresas.length}` : JSON.stringify(vista)} abierta={empresa !== undefined} m={vista === "nueva" ? undefined : vista} alGuardar={empresas.poner} alCerrar={() => setEmpresa(undefined)} />}
    </Pagina>
  );
}

function Tarjeta({ e, hoy, alAbrir }: { e: Equipo; hoy: string; alAbrir: () => void }) {
  const { edita } = usePermiso();
  const vigente = promocionVigente(e, hoy);
  const conPromo = e.promo_precio !== null || e.promo_texto;
  return (
    <Card className="pt-0">
      {e.fotos[0] ? <Foto id={e.fotos[0]} alt={e.nombre} className="h-44 w-full border-b p-3" /> : <div className="flex h-44 items-center justify-center border-b bg-muted/50 text-sm text-muted-foreground">Sin foto</div>}
      <CardContent className="grid flex-1 content-between gap-3">
        <div className="grid gap-1">
          <div className="flex items-start gap-2">
            <h3 className="min-w-0 flex-1 font-medium">{frase(e.nombre)}</h3>
            {edita && <Button variant="ghost" size="icon-sm" className="-mt-1 -mr-1" aria-label={`Editar ${e.nombre}`} title="Editar" onClick={alAbrir}><PencilIcon /></Button>}
          </div>
          <div className="text-sm tabular-nums">
            {vigente && e.promo_precio !== null
              ? <><span className="font-medium">{enDinero(e.promo_precio, e.moneda)}</span>{e.precio !== null && <span className="text-muted-foreground line-through"> {enDinero(e.precio, e.moneda)}</span>}</>
              : e.precio !== null ? enDinero(e.precio, e.moneda) : <span className="text-muted-foreground">Sin precio</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {!e.activo && <Estado tono="nada">Desactivado</Estado>}
          {conPromo && <Estado tono={vigente ? "bien" : "mal"}>{vigente ? `Promoción al ${diaCalendario(e.promo_hasta!)}` : "Promoción vencida"}</Estado>}
          {!e.se_puede_decir && <Estado tono="ojo">Falta qué se puede decir</Estado>}
          <Estado tono="nada">{cuantos(e.copys, "copy", "copys")}</Estado>
        </div>
      </CardContent>
    </Card>
  );
}

const leerPrecio = (v: FormDataEntryValue | null): number | null => {
  const t = String(v ?? "").replace(/[$,\s]/g, "");
  return t ? Number(t) : null;
};
const enCaja = (n: number | null | undefined) => (n ? new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(n) : "");

function FormaEquipo({ abierta, e, familias, alGuardar, alCerrar }: { abierta: boolean; e: Equipo | undefined; familias: string[]; alGuardar: (d: Lista) => void; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const [familia, setFamilia] = useState(e?.familia ?? "ninguna");
  const [moneda, setMoneda] = useState(e?.moneda ?? "MXN");
  const [fotos, setFotos] = useState(e?.fotos ?? []);
  const [activo, setActivo] = useState(e?.activo ?? true);
  const guardar = async (d: FormData) => {
    const t = (k: string) => String(d.get(k) ?? "");
    const cuerpo = {
      nombre: t("nombre"), sku: t("sku"), familia: familia === "ninguna" ? null : familia, moneda, precio: leerPrecio(d.get("precio")), promo_precio: leerPrecio(d.get("promo_precio")), promo_texto: t("promo_texto"),
      promo_hasta: t("promo_hasta") || null, se_puede_decir: t("se_puede_decir"), no_decir: t("no_decir"), fotos, activo,
    };
    if (!(await hacer(async () => alGuardar(await api(e ? `/equipos/${e.id}` : "/equipos", { metodo: e ? "PUT" : "POST", cuerpo }))))) return;
    toast.success("Equipo guardado");
    alCerrar();
  };
  return (
    <Ventana abierta={abierta} ancha titulo={e ? frase(e.nombre) : "Nuevo equipo"} accion="Guardar" ocupado={ocupado} error={error} alGuardar={(d) => void guardar(d)} alCerrar={alCerrar}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="nombre">Nombre</FieldLabel>
          <Input id="nombre" name="nombre" required maxLength={80} defaultValue={e?.nombre} placeholder="ultrasonido portátil EBit 50" autoComplete="off" />
          <FieldDescription>Como se lo dirías al médico, con el tipo de equipo y el modelo. Así sale en los mensajes.</FieldDescription>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field><FieldLabel htmlFor="familia">Tipo de equipo</FieldLabel><Elegir id="familia" valor={familia} valores={[["ninguna", "Fuera del plan"], ...familias.map((f): [string, string] => [f, f])]} alCambiar={setFamilia} /></Field>
          <Field><FieldLabel htmlFor="sku">Código en Limenka (opcional)</FieldLabel><Input id="sku" name="sku" maxLength={40} defaultValue={e?.sku ?? ""} autoComplete="off" /></Field>
          <Field><FieldLabel htmlFor="precio">Precio de lista</FieldLabel><Input id="precio" name="precio" inputMode="decimal" defaultValue={enCaja(e?.precio)} placeholder="Déjalo vacío si no se dice" autoComplete="off" className="tabular-nums" /></Field>
          <Field><FieldLabel htmlFor="moneda">Moneda</FieldLabel><Elegir id="moneda" valor={moneda} valores={[["MXN", "Pesos (MXN)"], ["USD", "Dólares (USD)"]]} alCambiar={setMoneda} /></Field>
        </div>
        <FieldSet className="rounded-lg border p-3">
          <FieldLegend variant="label">Promoción</FieldLegend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field><FieldLabel htmlFor="promo_precio">Precio de promoción</FieldLabel><Input id="promo_precio" name="promo_precio" inputMode="decimal" defaultValue={enCaja(e?.promo_precio)} autoComplete="off" className="tabular-nums" /></Field>
            <Field><FieldLabel htmlFor="promo_hasta">Último día</FieldLabel><Input id="promo_hasta" name="promo_hasta" type="date" defaultValue={e?.promo_hasta ?? ""} /></Field>
          </div>
          <Field><FieldLabel htmlFor="promo_texto">En qué consiste</FieldLabel><Input id="promo_texto" name="promo_texto" maxLength={300} defaultValue={e?.promo_texto ?? ""} placeholder="Incluye el carro y un segundo transductor" autoComplete="off" /></Field>
          <FieldDescription>Pasado el último día deja de usarse sola.</FieldDescription>
        </FieldSet>
        <Field>
          <FieldLabel htmlFor="se_puede_decir">Lo que se puede decir</FieldLabel>
          <Textarea id="se_puede_decir" name="se_puede_decir" rows={5} maxLength={2000} defaultValue={e?.se_puede_decir} placeholder={"Pesa 4 kilos.\nDos transductores: convexo y lineal.\nGarantía de 2 años."} />
          <FieldDescription>Un dato por renglón. La IA no puede afirmar nada que no esté aquí: garantía, entrega, pagos, certificados.</FieldDescription>
        </Field>
        <Field><FieldLabel htmlFor="no_decir">Lo que no se debe decir (opcional)</FieldLabel><Textarea id="no_decir" name="no_decir" rows={2} maxLength={1000} defaultValue={e?.no_decir} /></Field>
        <Field>
          <FieldLabel>Fotos</FieldLabel>
          {fotos.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {fotos.map((f, i) => (
                <li key={f} className="relative">
                  <Foto id={f} alt={`Foto ${i + 1}`} className="size-20 rounded-lg border p-1" />
                  <Button type="button" variant="secondary" size="icon-xs" className="absolute -top-1.5 -right-1.5 rounded-full border" aria-label={`Quitar la foto ${i + 1}`} onClick={() => setFotos(fotos.filter((x) => x !== f))}><XIcon /></Button>
                </li>
              ))}
            </ul>
          )}
          {fotos.length < 6 && <SubirImagen varias alSubir={(x) => setFotos((v) => (v.includes(x.id) || v.length > 5 ? v : [...v, x.id]))}>Agregar fotos</SubirImagen>}
          <FieldDescription>Mejor sobre fondo blanco y de al menos 1000 píxeles: la app quita el fondo sola al hacer el arte.</FieldDescription>
        </Field>
        {e && <Field orientation="horizontal"><Switch id="activo" checked={activo} onCheckedChange={setActivo} /><FieldLabel htmlFor="activo">Se está promoviendo</FieldLabel></Field>}
      </FieldGroup>
    </Ventana>
  );
}

function FormaEmpresa({ abierta, m, alGuardar, alCerrar }: { abierta: boolean; m: Empresa | undefined; alGuardar: (d: { empresas: Empresa[] }) => void; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const [logo, setLogo] = useState(m?.logo ?? null);
  const guardar = async (d: FormData) => {
    const cuerpo = { nombre: d.get("nombre"), color: d.get("color"), logo };
    if (await hacer(async () => alGuardar(await api(m ? `/empresas/${m.id}` : "/empresas", { metodo: m ? "PUT" : "POST", cuerpo })))) alCerrar();
  };
  return (
    <Ventana abierta={abierta} titulo={m ? m.nombre : "Agregar empresa"} accion="Guardar" ocupado={ocupado} error={error} alGuardar={(d) => void guardar(d)} alCerrar={alCerrar}>
      <FieldGroup>
        <Field><FieldLabel htmlFor="empresa-nombre">Nombre</FieldLabel><Input id="empresa-nombre" name="nombre" required maxLength={60} defaultValue={m?.nombre} autoComplete="off" /></Field>
        <Field><FieldLabel htmlFor="empresa-color">Color principal</FieldLabel><Input id="empresa-color" name="color" type="color" defaultValue={m?.color ?? "#0b5d73"} className="h-10 w-20 p-1" /></Field>
        <Field>
          <FieldLabel>Logo</FieldLabel>
          {logo && <Foto id={logo} alt="Logo" className="h-16 w-40 rounded-lg border p-2" />}
          <div className="flex gap-2"><SubirImagen lado={800} alSubir={(x) => setLogo(x.id)}>{logo ? "Cambiar logo" : "Subir logo"}</SubirImagen>{logo && <Button type="button" variant="ghost" size="sm" onClick={() => setLogo(null)}>Quitar</Button>}</div>
          <FieldDescription>De preferencia PNG con fondo transparente.</FieldDescription>
        </Field>
      </FieldGroup>
    </Ventana>
  );
}
