import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Toaster } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Armazon, Marca } from "./Armazon";
import { api, SESION_TERMINADA } from "./api";
import { Datos } from "./Datos";
import { Descargas } from "./Descargas";
import { ContextoYo, mensajeDe, ProveedorDeEstado, type Yo } from "./estado";
import { Aviso } from "./piezas";
import { useRuta, useTituloDePagina } from "./ruta";
import { InteligenciaArtificial } from "./IA";
import { Artes } from "./mensajes/Artes";
import { Copys } from "./mensajes/Copys";
import { Equipos } from "./mensajes/Equipos";
import { Seleccion } from "./Seleccion";
import { Usuarios } from "./Usuarios";
import { Bajas } from "./whatsapp/Bajas";
import { Numeros } from "./whatsapp/Numeros";
import { Respuestas } from "./whatsapp/Respuestas";

const quienSoy = () => api<{ activa: boolean } & Yo>("/sesion").then((s) => (s.activa ? { nombre: s.nombre, permiso: s.permiso } : null), () => null);

export function App() {
  // undefined: todavía no se sabe; null: nadie ha entrado.
  const [yo, setYo] = useState<Yo | null>();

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
            <Armazon alSalir={() => void api("/sesion", { metodo: "DELETE" }).then(() => setYo(null), () => {})}><Pantalla /></Armazon>
          </ProveedorDeEstado>
        </ContextoYo>
      )}
      <Toaster position="bottom-center" />
    </TooltipProvider>
  );
}

const PANTALLAS: Record<string, () => ReactNode> = {
  datos: Datos, descargas: Descargas, numeros: Numeros, respuestas: Respuestas, bajas: Bajas, usuarios: Usuarios, equipos: Equipos, copys: Copys, artes: Artes, ia: InteligenciaArtificial,
};

function Pantalla() {
  const { camino } = useRuta();
  const Cual = PANTALLAS[camino.split("/")[1] ?? ""] ?? Seleccion;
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
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-sidebar p-6">
      <Marca />
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-lg"><h1>Entra a Remarketing</h1></CardTitle>
          <CardDescription>Campañas de WhatsApp con los datos de Limenka.</CardDescription>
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
