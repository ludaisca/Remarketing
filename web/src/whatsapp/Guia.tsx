import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Aviso, Pagina } from "../piezas";
import { Enlace } from "../ruta";

const CAMPOS = [
  "messages", "user_preferences", "message_template_status_update", "message_template_quality_update", "template_category_update", "phone_number_quality_update", "phone_number_name_update",
  "account_update", "business_capability_update",
];

const Fuera = ({ a, children }: { a: string; children: ReactNode }) => <a href={a} target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-4">{children}</a>;
const B = ({ children }: { children: ReactNode }) => <span className="font-medium text-foreground">{children}</span>;

function Paso({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
      <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground tabular-nums">{n}</span>
      <div className="grid gap-2 pb-8">
        <h2 className="pt-1 font-medium">{titulo}</h2>
        <div className="grid gap-2 text-muted-foreground [&_ol]:grid [&_ol]:list-decimal [&_ol]:gap-1.5 [&_ol]:pl-5 [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-1.5 [&_ul]:pl-5">{children}</div>
      </div>
    </li>
  );
}

export function Guia() {
  return (
    <Pagina titulo="Conectar números, paso a paso" acciones={<Enlace a="/numeros" className={buttonVariants({ variant: "outline" })}>Volver a Números</Enlace>}>
      <div className="grid max-w-3xl gap-6 text-sm leading-relaxed">
        <p className="text-muted-foreground">Los pasos 1 a 5 se hacen una sola vez. Después, cada número se agrega con un clic. Los nombres de los botones van en inglés, como están en la documentación de Meta; en tu pantalla pueden salir en español.</p>
        <Aviso tono="ojo">No uses la App que ya tiene WAB. Cada App manda sus avisos a una sola dirección: si cambias la de WAB, sus bots dejan de recibir mensajes. Crea una App nueva, como dice el paso 1.</Aviso>
        <ol>
          <Paso n={1} titulo="Crea una App nueva en Meta">
            <ol>
              <li>Entra a <Fuera a="https://developers.facebook.com/apps">developers.facebook.com/apps</Fuera> y elige <B>Create App</B>.</li>
              <li>Ponle un nombre, por ejemplo «Remarketing», y tu correo.</li>
              <li>En el caso de uso elige <B>Connect with customers through WhatsApp</B>.</li>
              <li>Elige el portafolio de negocio donde están tus números y termina con <B>Create app</B>.</li>
            </ol>
          </Paso>
          <Paso n={2} titulo="Copia el identificador y la clave secreta">
            <p>En la App, abre <B>App settings</B> y luego <B>Basic</B>. Ahí están <B>App ID</B> y <B>App secret</B>; la clave se ve con el botón <B>Show</B>.</p>
          </Paso>
          <Paso n={3} titulo="Genera un token que no caduque">
            <ol>
              <li>Entra a la <Fuera a="https://business.facebook.com/settings/">configuración del negocio</Fuera> y abre <B>Users</B>, <B>System users</B>.</li>
              <li>Crea uno con <B>Add</B> y rol <B>Admin</B>, o usa uno que ya tengas.</li>
              <li>Con <B>Assign assets</B> dale dos cosas: la App nueva, con <B>Manage app</B>, y cada cuenta de WhatsApp que vayas a conectar, con <B>Manage WhatsApp Business accounts</B>.</li>
              <li>Elige <B>Generate token</B>, selecciona la App nueva y, en la caducidad, la opción de que no venza (<B>Never</B>).</li>
              <li>Marca los permisos <B>whatsapp_business_management</B> y <B>whatsapp_business_messaging</B>. Copia el token: Meta lo muestra una sola vez.</li>
            </ol>
            <p>No uses <B>Revoke tokens</B> en un usuario del sistema que ya use WAB: eso apaga todos sus tokens.</p>
          </Paso>
          <Paso n={4} titulo="Pega las tres claves aquí">
            <p>En Números elige <B>Conectar con Meta</B>. La app comprueba que las tres sean de la misma App y que tengan los permisos. Si algo falta, te dice qué.</p>
          </Paso>
          <Paso n={5} titulo="Dile a Meta a dónde mandar los avisos">
            <ol>
              <li>En la App de Meta abre <B>Use cases</B>, <B>Customize</B> y <B>Configuration</B>.</li>
              <li>Copia de Números la <B>Callback URL</B> y el <B>Verify token</B>, pégalos y guarda. En Números debe aparecer «Meta ya conoce la dirección».</li>
              <li>En la lista de campos (<B>Webhook fields</B>) suscribe estos: <span className="font-mono text-xs">{CAMPOS.join(", ")}</span>.</li>
              <li>Publica la App con <B>Publish</B>. Sin publicar, Meta solo manda avisos de prueba. Te pedirá la dirección de tu aviso de privacidad: sirve la de la empresa.</li>
            </ol>
          </Paso>
          <Paso n={6} titulo="Conecta el primer número">
            <p><B>Si ya está en WAB:</B> elige <B>Agregar números</B> y luego <B>Conectar</B>. No lo borres de Meta, no lo registres de nuevo y no lo actives: WAB lo sigue usando igual. Empieza con uno de poco movimiento.</p>
            <p><B>Si es nuevo:</B></p>
            <ol>
              <li>En el <Fuera a="https://business.facebook.com/wa/manage/phone-numbers/">Administrador de WhatsApp</Fuera> agrégalo y verifícalo con el código por SMS o llamada. No puede estar en uso en la app de WhatsApp: primero hay que borrar esa cuenta en el teléfono.</li>
              <li>Pon un método de pago en esa cuenta de WhatsApp. Sin él Meta no entrega plantillas.</li>
              <li>Asigna la cuenta al usuario del sistema, como en el paso 3, si es una cuenta nueva.</li>
              <li>Conéctalo aquí. Aparece como «Falta activarlo»: elige <B>Activar</B> y pon un PIN de 6 números.</li>
            </ol>
          </Paso>
          <Paso n={7} titulo="Pruébalo antes de conectar los demás">
            <ol>
              <li>En la tarjeta del número elige <B>Probar</B> y escríbele desde tu WhatsApp.</li>
              <li>Comprueba que el mensaje aparece aquí y, si el número está en WAB, que también llegó a WAB y que su bot contestó.</li>
              <li>Contéstate con el botón de la prueba y mira que salga Entregado.</li>
            </ol>
            <p>Si el mensaje llega aquí pero ya no a WAB, elige <B>Desconectar</B> en ese número y avisa antes de seguir.</p>
          </Paso>
        </ol>
      </div>
    </Pagina>
  );
}
