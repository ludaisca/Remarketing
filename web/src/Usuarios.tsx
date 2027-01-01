import { UserPlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api } from "./api";
import { type Permiso, useEnvio, useLectura, usePermiso } from "./estado";
import { fecha, fechaHora } from "./formato";
import { Aviso, Elegir, Estado, Pagina, useUltimo, Vacio, Ventana } from "./piezas";
import { type Columna, Doble, Tabla } from "./Tabla";

interface Usuario { id: number; usuario: string; nombre: string; permiso: Permiso; activo: boolean; creado_en: string; ultima_entrada: string | null }

const PERMISOS: Record<Permiso, [nombre: string, puede: string]> = {
  administrador: ["Administrador", "Puede hacer todo: números, usuarios, reglas, llaves y mandar plantillas a Meta."],
  editor: ["Editor", "Contesta chats, prepara equipos, copys y artes, revisa casos y marca No contactar."],
  lectura: ["Solo lectura", "Ve todo lo demás, sin cambiar nada."],
};

const COLUMNAS: Columna<Usuario>[] = [
  { titulo: "Nombre", ver: (u) => <Doble arriba={<span className="font-medium">{u.nombre}</span>} abajo={u.usuario} /> },
  { titulo: "Permiso", ver: (u) => PERMISOS[u.permiso][0], desde: "sm" },
  { titulo: "Situación", ver: (u) => <Estado tono={u.activo ? "bien" : "nada"}>{u.activo ? "Activo" : "Desactivado"}</Estado>, desde: "sm" },
  { titulo: "Última entrada", ver: (u) => (u.ultima_entrada ? fechaHora(u.ultima_entrada) : "—"), desde: "md", numero: true },
  { titulo: "Alta", ver: (u) => fecha(u.creado_en), desde: "lg", numero: true },
];

export function Usuarios() {
  const { admin } = usePermiso();
  const { datos, error, cargando, poner } = useLectura<{ usuarios: Usuario[] }>("/usuarios");
  const [elegido, setElegido] = useState<Usuario | "nuevo">();
  const visto = useUltimo(elegido);
  return (
    <Pagina titulo="Usuarios" fija acciones={admin && <Button onClick={() => setElegido("nuevo")}><UserPlusIcon data-icon="inline-start" />Nuevo usuario</Button>}>
      <p className="text-sm text-muted-foreground">La cuenta principal se define en el servidor y no aparece aquí: siempre puede entrar.</p>
      {error && <Aviso tono="error">{error}</Aviso>}
      <Tabla
        nombre="Usuarios" columnas={COLUMNAS} filas={datos?.usuarios} clave={(u) => String(u.id)} alAbrir={(u) => () => setElegido(u)} resumen={(u) => PERMISOS[u.permiso][0]} lado={(u) => (u.activo ? "Activo" : "Desactivado")}
        cargando={cargando} pagina="" vacio={<Vacio icono={<UserPlusIcon />} titulo="Todavía no hay usuarios">Crea uno para cada persona, así nadie comparte contraseña.</Vacio>}
      />
      {visto && <Forma key={visto === "nuevo" ? "nuevo" : visto.id} abierta={elegido !== undefined} u={visto === "nuevo" ? undefined : visto} alGuardar={poner} alCerrar={() => setElegido(undefined)} />}
    </Pagina>
  );
}

function Forma({ abierta, u, alGuardar, alCerrar }: { abierta: boolean; u: Usuario | undefined; alGuardar: (d: { usuarios: Usuario[] }) => void; alCerrar: () => void }) {
  const { ocupado, error, hacer } = useEnvio();
  const [permiso, setPermiso] = useState<Permiso>(u?.permiso ?? "editor");
  const [activo, setActivo] = useState(u?.activo ?? true);
  const guardar = async (d: FormData) => {
    const comunes = { nombre: d.get("nombre"), permiso };
    const bien = await hacer(async () => alGuardar(u
      ? await api(`/usuarios/${u.id}`, { metodo: "PUT", cuerpo: { ...comunes, activo, clave: d.get("clave") || null } })
      : await api("/usuarios", { metodo: "POST", cuerpo: { ...comunes, usuario: d.get("usuario"), clave: d.get("clave") } })));
    if (!bien) return;
    toast.success(u ? "Usuario guardado" : "Usuario creado");
    alCerrar();
  };
  return (
    <Ventana
      abierta={abierta} titulo={u ? u.nombre : "Nuevo usuario"} bajada={u ? u.usuario : "Pásale tú el usuario y la contraseña: la app no manda correos."} accion={u ? "Guardar" : "Crear usuario"}
      ocupado={ocupado} error={error} alGuardar={(d) => void guardar(d)} alCerrar={alCerrar}
    >
      <FieldGroup>
        <Field><FieldLabel htmlFor="nombre">Nombre</FieldLabel><Input id="nombre" name="nombre" required maxLength={100} defaultValue={u?.nombre} autoComplete="off" /></Field>
        {!u && <Field><FieldLabel htmlFor="usuario-nuevo">Usuario</FieldLabel><Input id="usuario-nuevo" name="usuario" required minLength={3} maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false} /></Field>}
        <Field>
          <FieldLabel htmlFor="clave-nueva">{u ? "Contraseña nueva" : "Contraseña"}</FieldLabel>
          <Input id="clave-nueva" name="clave" type="password" required={!u} minLength={10} maxLength={200} autoComplete="new-password" />
          <FieldDescription>{u ? "Déjala vacía para no cambiarla. Al cambiarla se cierran sus sesiones." : "Al menos 10 caracteres."}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="permiso">Permiso</FieldLabel>
          <Elegir id="permiso" valor={permiso} valores={Object.entries(PERMISOS).map(([v, [n]]) => [v, n])} alCambiar={(v) => setPermiso(v as Permiso)} />
          <FieldDescription>{PERMISOS[permiso][1]}</FieldDescription>
        </Field>
        {u && <Field orientation="horizontal"><Switch id="activo" checked={activo} onCheckedChange={setActivo} /><FieldLabel htmlFor="activo">Puede entrar</FieldLabel></Field>}
      </FieldGroup>
    </Ventana>
  );
}
