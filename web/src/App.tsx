import { type FormEvent, useEffect, useState } from "react";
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
import { mensajeDe, ProveedorDeEstado } from "./estado";
import { Aviso } from "./piezas";
import { useRuta, useTituloDePagina } from "./ruta";
import { Seleccion } from "./Seleccion";

export function App() {
  const [sesion, setSesion] = useState<"revisando" | "activa" | "cerrada">("revisando");

  useEffect(() => {
    api<{ activa: boolean }>("/sesion").then((s) => setSesion(s.activa ? "activa" : "cerrada"), () => setSesion("cerrada"));
    const terminada = () => setSesion("cerrada");
    window.addEventListener(SESION_TERMINADA, terminada);
    return () => window.removeEventListener(SESION_TERMINADA, terminada);
  }, []);

  if (sesion === "revisando") return null;
  return (
    <TooltipProvider>
      {sesion === "cerrada" ? <Entrar alEntrar={() => setSesion("activa")} /> : (
        <ProveedorDeEstado>
          <Armazon alSalir={() => void api("/sesion", { metodo: "DELETE" }).then(() => setSesion("cerrada"), () => {})}><Pantalla /></Armazon>
        </ProveedorDeEstado>
      )}
      <Toaster position="bottom-center" />
    </TooltipProvider>
  );
}

function Pantalla() {
  const { camino } = useRuta();
  return camino.startsWith("/datos") ? <Datos /> : camino.startsWith("/descargas") ? <Descargas /> : <Seleccion />;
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
          <CardDescription>A quién escribirle por WhatsApp, según los datos de Limenka.</CardDescription>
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
