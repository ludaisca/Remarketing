import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Toaster } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/use-mobile";
import { Armazon, Marca } from "./Armazon";
import { api, SESION_TERMINADA } from "./api";
import { type Apariencia, apariencia, usarGuardada } from "./apariencia";
import { Chats } from "./chats/Chats";
import { Datos } from "./Datos";
import { Descargas } from "./Descargas";
import { Envios } from "./envios/Envios";
import { Resultados } from "./resultados/Resultados";
import { ContextoYo, mensajeDe, ProveedorDeEstado, type Yo } from "./estado";
import { Aviso } from "./piezas";
import { ir, useRuta, useTituloDePagina } from "./ruta";
import { InteligenciaArtificial } from "./IA";
import { Artes } from "./mensajes/Artes";
import { Copys } from "./mensajes/Copys";
import { Equipos } from "./mensajes/Equipos";
import { Etiquetas } from "./Etiquetas";
import { Inicio } from "./Inicio";
import { Personalizacion } from "./Personalizacion";
import { Red } from "./Red";
import { Seleccion } from "./Seleccion";
import { Usuarios } from "./Usuarios";
import { Bajas } from "./whatsapp/Bajas";
import { Numeros } from "./whatsapp/Numeros";

async function quienSoy(): Promise<Yo | null> {
  const s = await api<{ activa: boolean; apariencia: Partial<Apariencia> | null } & Yo>("/sesion").catch(() => null);
  if (!s?.activa) return null;
  usarGuardada(s.apariencia);
  // La página con la que cada quien quiere empezar; solo al abrir la app.
  if (!sessionStorage.getItem("abierta") && location.pathname === "/") ir(apariencia().inicio, true);
  sessionStorage.setItem("abierta", "si");
  return { nombre: s.nombre, permiso: s.permiso };
}

export function App() {
  // undefined: todavía no se sabe; null: nadie ha entrado.
  const [yo, setYo] = useState<Yo | null>();
  const telefono = useIsMobile();

  useEffect(() => {
    void quienSoy().then(setYo);
    const terminada = () => setYo(null);
    window.addEventListener(SESION_TERMINADA, terminada);
    return () => window.removeEventListener(SESION_TERMINADA, terminada);
  }, []);

  if (yo === undefined) return null;
  return (
    <TooltipProvider>
      {yo === null ? <Entrar alEntrar={() => void quienSoy().then(setYo)} /> : (
        <ContextoYo value={yo}>
          <ProveedorDeEstado>
            <Armazon alSalir={() => void api("/sesion", { metodo: "DELETE" }).then(() => { sessionStorage.clear(); setYo(null); }, () => {})}><Red><Pantalla /></Red></Armazon>
          </ProveedorDeEstado>
        </ContextoYo>
      )}
      <Toaster position={telefono ? "top-center" : "bottom-center"} />
    </TooltipProvider>
  );
}

const Mudada = ({ a }: { a: string }) => {
  useEffect(() => void ir(a, true), [a]);
  return null;
};
const PANTALLAS: Record<string, () => ReactNode> = {
  "": Inicio, chats: Chats, respuestas: () => <Mudada a="/chats" />, seleccion: Seleccion, etiquetas: Etiquetas, personalizacion: Personalizacion,
  datos: Datos, descargas: Descargas, numeros: Numeros, envios: Envios, resultados: Resultados, bajas: Bajas, usuarios: Usuarios, equipos: Equipos, copys: Copys, artes: Artes, ia: InteligenciaArtificial,
};

function Pantalla() {
  const { camino } = useRuta();
  const Cual = PANTALLAS[camino.split("/")[1] ?? ""] ?? Inicio;
  // Con `void`: en los navegadores nuevos scrollTo devuelve una promesa, y React la tomaría por la función de limpieza.
  useEffect(() => void scrollTo({ top: 0 }), [camino]);
  return <Cual />;
}

function Entrar({ alEntrar }: { alEntrar: () => void }) {
  useTituloDePagina("Entrar");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setEnviando(true);
    setError("");
    try {
      await api("/sesion", { metodo: "POST", cuerpo: { usuario: d.get("usuario"), clave: d.get("clave") } });
      alEntrar();
    } catch (err) {
      setError(mensajeDe(err, "No se pudo entrar."));
      setEnviando(false);
    }
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-sidebar p-4">
      <Marca />
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-lg"><h1>Entra a Remarketing</h1></CardTitle>
          <CardDescription>WhatsApp y los datos de Limenka en un solo lugar.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void enviar(e)}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="usuario">Usuario</FieldLabel>
                <Input id="usuario" name="usuario" autoComplete="username" autoCapitalize="none" required autoFocus />
              </Field>
              <Field>
                <FieldLabel htmlFor="clave">Contraseña</FieldLabel>
                <Input id="clave" name="clave" type="password" autoComplete="current-password" required />
              </Field>
              {error && <Aviso tono="error">{error}</Aviso>}
              <Button type="submit" size="lg" disabled={enviando}>{enviando && <Spinner data-icon="inline-start" />}{enviando ? "Entrando…" : "Entrar"}</Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
