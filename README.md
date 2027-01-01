# Remarketing

App independiente para el remarketing por WhatsApp con los datos comerciales de Limenka. Es un proyecto aparte de WAB: no comparte con él código, base de datos ni contenedor, y sus contactos no se cruzan con los de WAB. Hasta el 31 de diciembre de 2026 vivió en la carpeta `remarketing/` de ese repositorio.

**Va a reemplazar a WAB y empieza de cero**: no se traen sus datos. Conecta números directo a Meta o por Colibly, recibe y contesta conversaciones, crea mensajes y artes, y manda la lista del día. **Los envíos nacen apagados**: nada sale hasta que un administrador los enciende, y nada se contesta sin una persona.

- Fase 1 (hecha): descarga los datos de Limenka a tablas propias y permite consultarlos.
- Fase 2 (hecha): reglas de la metodología, lista del día, motivo de cada exclusión y revisión manual de 100 casos.
- Etapa 1 (hecha): números de WhatsApp conectados directo a Meta, respuestas, bajas y usuarios con permisos.
- Etapa 2 (hecha): catálogo de equipos y creador de copys con IA, hasta la aprobación de Meta.
- Etapa 3 (hecha): creador de artes.
- Chats y personalización (hecho): conversaciones completas, etiquetas, lectura del interés con IA, avisos y apariencia por usuario.
- Etapa 4 (hecha): envíos de la lista del día, apagados hasta que alguien los encienda, y Colibly como otro camino para conectar números.
- Etapa 5 (hecha): resultados, del mensaje a la venta, con un grupo sin mensaje para comparar.

## Cómo funciona la descarga

- El periodo se parte en tramos: de 3 días donde se piden seguimientos (son lo más pesado) y de un mes donde no. Cada tramo es una fila en la base, así que un reinicio o despliegue continúa donde iba.
- Máximo 4 consultas simultáneas (`LIMENKA_SIMULTANEAS`): el CRM de Limenka es de producción.
- Limenka no avisa qué registros viejos cambiaron. Por eso la descarga diaria vuelve a leer todo el periodo.
- Lo que una descarga completa ya no trae se marca como ausente, no se borra. Una esfera que el token dejó de ver no cuenta como ausente.
- Con 3 fallas seguidas se detiene. "Reanudar lo que falta" repite solo los tramos pendientes o fallidos.
- La diaria solo arranca dentro de las 4 horas siguientes a la hora elegida, en horario de la Ciudad de México.

## Cómo se elige a quién escribirle

`servidor/seleccion/reglas.ts` decide teléfono por teléfono con funciones puras: recibe todo lo que se sabe de un número y devuelve su lugar en la fila o los motivos por los que queda fuera. El grupo **Selección** del menú muestra el resultado, y la página *Reglas* lo explica.

- **La llave es el teléfono a 10 dígitos**, sin importar esfera ni nombre. Un contacto sin teléfono válido también aparece, con su motivo, para que el total siempre cuadre.
- **Las notas se leen con patrones** (`notas.ts`), no con IA. Se separan las automáticas de Limenka, las plantillas del ejecutivo y lo que escribió una persona; solo esto último cuenta como seguimiento. Los mensajes pegados en una nota no se interpretan. Al cambiar un patrón, agrega el caso a `pruebas/reglas.test.ts` con texto inventado.
- **"No contactar" es permanente** y se guarda aparte (`bloqueos`): sobrevive aunque la nota desaparezca de Limenka. Solo una persona lo levanta; después, únicamente una nota nueva lo vuelve a poner.
- Las demás negativas en notas caducan: "no es del ramo" y "número equivocado" si después hubo una cotización; "ya compró" y "no le interesa" si después hubo una cotización o un registro nuevo.
- **Orden:** oportunidades, clientes y leads de prioridad 1; luego lo mismo en prioridad 2; dentro de cada grupo, lo más reciente primero.
- **Se calcula solo** al terminar cada descarga y al cambiar el día, o con "Volver a calcular". Con 214 mil contactos y 1.2 millones de seguimientos tarda unos 2 minutos, en el mismo proceso y sin congelar la pantalla. Mientras hay una descarga en curso, espera.
- La lista es del siguiente día hábil: de lunes a viernes, sin los descansos obligatorios de la Ley Federal del Trabajo (`tiempo.ts`).
- La revisión guarda una copia de cada decisión, así que no cambia aunque se vuelva a calcular.

## Números de WhatsApp

La página *Números* trae la guía para conectar uno, paso a paso. Lo que conviene saber antes de tocar el código (`servidor/meta`):

- Cada App de Meta tiene su propia dirección de avisos, con un final secreto, y cada aviso se comprueba con la firma de la App. El token, la clave secreta y el PIN se guardan cifrados y no se vuelven a mostrar.
- **Conectar un número no cambia nada en Meta por su cuenta**: la dirección de avisos la pega una persona en el panel. Un mismo número puede avisar a dos sistemas si cada uno usa su propia App.
- La app vuelve a leer sola calidad, límite y estado de las plantillas (`vigilante.ts`).
- Quien contesta BAJA (o algo equivalente) queda en *No contactar* en todos los números. Ahí mismo se importa un CSV `telefono,tipo,fecha` con las bajas, los bloqueados y los últimos envíos de otro sistema.
- Solo se puede mandar una prueba a un teléfono que le haya escrito a ese número en las últimas 24 horas.

### Por Colibly

Otro camino para los números que ya están en [Colibly](https://crm.colibly.com/docs/api) (`servidor/colibly`). Para el resto de la app, un número conectado así es igual a los demás: `salida.ts` decide por dónde sale cada mensaje.

- Hace falta una llave de su API con los permisos `conversations:read`, `messages:send` y `webhooks:manage`. Se guarda cifrada. Hay una sola cuenta de Colibly.
- **Al conectar un número, la app crea en Colibly su propio webhook**, solo con los números elegidos aquí. Los que ya existan no se tocan. Cada aviso se comprueba con su firma.
- Lo que su API no permite: crear plantillas, mandarlas con imagen y mandar archivos. Tampoco dice si una plantilla trae cómo darse de baja, así que la pantalla pide comprobarlo.
- Permite 120 peticiones por minuto: salen de una en una, con pausa.
- Un mismo teléfono no puede estar conectado por los dos caminos.

## Envíos

`servidor/envios/cartero.ts` manda la lista del día, un mensaje a la vez y repartido en el horario. Lo que conviene saber antes de tocarlo:

- **Nace apagado.** Solo un administrador lo enciende; un editor puede ponerlo en pausa. No deja encenderlo sin un número y un mensaje listos.
- **Antes de cada mensaje vuelve a mirar todo** (`situacion.ts`): la baja, la respuesta o el envío de otro sistema que haya llegado un segundo antes ya cuenta.
- **A nadie se le manda dos veces.** El envío se aparta en la base antes de mandarlo. Si no hubo respuesta de WhatsApp, queda como *incierto* y no se repite. Durante un despliegue conviven dos contenedores: un candado deja que solo uno mande.
- **A quién le escribe cada número** (`reparto.ts`): a los grupos y esferas que se le elijan. Cada persona recibe un mensaje de su equipo y de su etapa; nunca uno de otro equipo. Si no hay uno, no se le manda nada y la pantalla dice cuál falta.
- **Topes:** los de cada número, el total de *Reglas* y el límite de Meta. Con calidad media, la mitad.
- **Un número se detiene solo** con calidad roja, con una restricción de Meta, si fallan demasiados mensajes o con un error que no se conoce (`codigos.ts`). Solo una persona lo reanuda. Una plantilla que Meta deja de aceptar sale de los envíos.
- No manda con datos de Limenka de más de 3 días: sin ellos no se sabe a quién atiende ya un ejecutivo.

## Resultados

Qué pasó después de cada mensaje. Se une con Limenka por teléfono.

- **Qué cuenta como qué** está en un solo lugar (`servidor/resultados/senales.ts`), para que todas las pantallas digan lo mismo: respuesta en 30 días, cotización nueva en 30 y pedido aprobado en 60 (sin demos, cancelados ni devueltos completos). Si hubo dos mensajes, cuenta para el último; si el mensaje no llegó, no cuenta.
- **Los porcentajes de cotización y venta** solo usan mensajes que ya cumplieron su plazo, según el último día descargado de Limenka.
- **«Mejor» o «peor» solo si la diferencia es clara** (`estadistica.ts`). Con pocos envíos dice que aún son pocos.
- **Grupo de comparación:** a 10 de cada 100 personas, elegidas al azar, no se les escribe durante 60 días. Sin él no se sabría cuántas habrían comprado de todos modos. Se cambia en *Envíos → Hoy → Ajustes*; entran cuando les habría tocado su mensaje y no gastan cupo. El sorteo depende del teléfono y de una clave propia de cada base, así que siempre da lo mismo.
- Limenka no manda importes: se cuentan ventas, no pesos. WhatsApp no avisa quién bloquea un número.
- Las consultas van de lo que pasó hacia su envío, y la conexión apaga el JIT de Postgres: con 65,000 envíos tardan cerca de un segundo.

## Chats

Lo que escriben a los números conectados llega a *Chats* (`servidor/chats`).

- **WhatsApp solo deja contestar libremente 24 horas** después del último mensaje de la persona. La pantalla dice cuánto falta y el servidor lo vuelve a comprobar al mandar.
- `ayudante.ts` trabaja después de cada aviso: baja el archivo (Meta lo borra a los 7 días) y, si se encendió, pasa a texto las notas de voz y lee el interés. Si la app se reinicia, sigue con lo que faltaba.
- Las fotos, audios y documentos se guardan en la base, en `adjuntos`. Todavía no se borran solos: si la base crece mucho, es lo primero que hay que mirar.
- **La IA nunca contesta**: propone un texto y una persona lo manda. Lo que gasta sin que nadie lo pida (leer el interés, notas de voz) **nace apagado** y solo mira lo que llega después de encenderlo. Cuenta para el mismo tope del mes.
- El criterio para decidir el interés se cambia en *Inteligencia artificial*, sin tocar código.
- Las etiquetas y "No contactar" son de la persona; el interés es de cada conversación.
- La campana guarda lo que conviene saber sin buscarlo (`novedades.ts`): un número con problemas, una plantilla aprobada o rechazada, alguien listo para comprar.

## Equipos, copys y artes

- **Equipos es la única fuente de lo que se puede afirmar**: precio, promoción con su último día y una lista de datos. Ni la IA ni una persona pueden mandar a Meta un mensaje con un precio, porcentaje o promesa que no esté ahí.
- `servidor/copys/revisar.ts` hace esas comprobaciones sin IA, con funciones puras que usan tanto el servidor como la pantalla. Se repiten cada vez que se lee un copy o un arte, así que un precio que cambia o una promoción que vence los marca solos.
- La IA escribe tres mensajes (precio, ventaja y pregunta) y otra petición los lee sin saber quién los escribió. **Mandar a Meta es la aprobación de una persona**, y solo la da un administrador.
- Un copy que ya está en Meta no se cambia: se duplica. Todos llevan al pie cómo darse de baja.
- En los artes la IA hace **solo el fondo**. La foto del equipo, el logo, los textos y el precio los acomoda `web/src/mensajes/componer.ts` en el navegador, en cuadrado (1080 × 1080) y horizontal (1200 × 628).
- La app no puede leer un arte que se sube terminado: su precio lo revisa una persona.
- La IA usa una sola llave de Google, guardada cifrada, con un tope de gasto al mes. El gasto que se muestra es un cálculo con los precios de `servidor/ia/google.ts`.

## Usuarios

Hay tres permisos: *administrador* (números, usuarios, IA y mandar a Meta), *editor* (chats, etiquetas, equipos, copys, artes, revisión y "No contactar") y *solo lectura*, que tampoco descarga archivos CSV. Cada quien cambia su propia apariencia. El administrador de las variables de entorno siempre entra, aunque no haya otro usuario.

## La interfaz

React con [shadcn/ui](https://ui.shadcn.com/) sobre Base UI y Tailwind 4. El servidor solo entrega los archivos ya construidos, por eso estas librerías van en `devDependencies`.

- **Los componentes de `web/src/components/ui` son nuestros**: shadcn los copia al repositorio. Para agregar uno: `npx shadcn@latest add <nombre>` (dentro del contenedor de Node). Después hay que traducir sus textos en inglés y quitar los que no se usen.
- **Los colores están en `web/src/tema.css`**, en claro y oscuro. En las pantallas se usan sus nombres (`bg-primary`, `text-muted-foreground`), nunca un color suelto: el principal lo elige cada persona. `primary` marca a quien entra y el gris a quien queda fuera.
- **Personalización** (`apariencia.ts`): color, tema, fondos, letra, espacio y esquinas son variables de CSS. `color.ts` ajusta la luz de cualquier tono hasta que el texto contrasta al menos 4.5 a 1, así que ningún color elegido deja algo ilegible. Se guarda en la cuenta y en el aparato, y `public/antes.js` la pone antes de pintar para que no parpadee.
- **Las páginas están en `mapa.ts`**: de ahí salen el menú, la barra del teléfono, las pestañas, la búsqueda (Ctrl+K) y la flecha para volver. Una página nueva se agrega ahí y en `App.tsx`.
- En el teléfono las tablas son listas (`lado` y `resumen` de cada tabla), los filtros van en una hoja y los botones crecen (`--toque`). Los tamaños de botones y campos salen de `--alto`, no de una medida fija.
- `piezas.tsx` y `Tabla.tsx` tienen lo que comparten las pantallas: página, avisos, filtros, panel lateral y tabla. Las columnas de la tabla se ocultan según el ancho que tenga, no según la ventana.
- Filtros, orden y página viven en la dirección, así que un enlace abre la misma vista.
- La política de seguridad solo permite archivos propios: nada de fuentes, scripts ni imágenes de otros sitios.

## Desplegar en Coolify

1. Nueva aplicación desde este repositorio, rama `main`, build pack **Docker Compose**, *base directory* `/`.
2. Variables (ver `.env.example`): `BD_CLAVE`, `CLAVE_CIFRADO`, `ADMIN_USUARIO`, `ADMIN_CLAVE`.
3. Dominio en el servicio `remarketing`, con el puerto 4000: `https://<subdominio>:4000` (ese puerto es el interno; se entra por HTTPS normal).

Después, entra y guarda el token de Limenka en la pantalla. Se cifra con `CLAVE_CIFRADO` y nunca se vuelve a mostrar. Si esa clave cambia, hay que volver a guardar el token de Limenka, las Apps de Meta y las llaves de Google y de Colibly. Cambiar `ADMIN_CLAVE` cierra todas las sesiones.

Respalda el volumen `remarketing_bd`: los "No contactar", las revisiones, los ajustes, los números conectados, los usuarios, los copys, los artes, las conversaciones con sus archivos, el historial de envíos y las preferencias solo existen ahí. Lo demás se puede volver a bajar.

## Desarrollo

Todo corre en Docker.

```bash
cp .env.example .env   # y llenarlo
docker compose -f docker-compose.yml -f docker-compose.local.yml up --build   # 127.0.0.1:17200

# Dependencias y tipos
docker run --rm -v "$PWD":/app -w /app node:22-slim sh -c "npm ci && npm run revisar"

# Pruebas: necesitan un Postgres desechable
docker network create remarketing-pruebas
docker run -d --rm --name remarketing-bd-pruebas --network remarketing-pruebas -e POSTGRES_PASSWORD=prueba postgres:16-alpine
docker run --rm --network remarketing-pruebas -e BD_PRUEBAS=postgres://postgres:prueba@remarketing-bd-pruebas:5432/postgres \
  -v "$PWD":/app -w /app node:22-slim npm run probar
```

Las pruebas usan un Limenka, un Meta, un Google y un Colibly simulados, con datos inventados (`META_URL`, `GOOGLE_URL` y `COLIBLY_URL` cambian a dónde se conecta). Nunca agregues respuestas reales, tokens ni datos de personas.

| Carpeta | Contenido |
|---|---|
| `servidor/limenka` | Cliente del endpoint, tramos, motor de descarga y guardado |
| `servidor/seleccion` | Teléfonos, equipos, lectura de notas, reglas y cálculo |
| `servidor/meta` | Cliente de Meta, avisos firmados, plantillas y vigilante |
| `servidor/colibly` | Cliente de Colibly, su cuenta y sus avisos |
| `servidor/envios` | Reparto de la lista, cartero, frenos y nombres |
| `servidor/resultados` | Qué cuenta como respuesta, cotización o venta, y cuándo una diferencia es real |
| `servidor/chats` | Conversaciones, archivos, lectura del interés y respuesta propuesta |
| `servidor/copys` | Comprobaciones de un mensaje y redactor con IA |
| `servidor/ia` | Cliente de Google, llave, costos y tope |
| `servidor/rutas` | API de la pantalla |
| `servidor/migraciones` | SQL en orden; se aplica solo al arrancar |
| `web/src` | Interfaz (`chats`: conversaciones; `envios`: envíos; `resultados`: resultados; `whatsapp`: números y bajas; `mensajes`: equipos, copys y artes) |
| `pruebas` | Un archivo por tema, cada uno con su propia base |
