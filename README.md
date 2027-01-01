# Remarketing

App independiente para el remarketing por WhatsApp con los datos comerciales de Limenka. Es un proyecto aparte de WAB: no comparte con él código, base de datos ni contenedor, y sus contactos no se cruzan con los de WAB. Hasta el 31 de diciembre de 2026 vivió en la carpeta `remarketing/` de ese repositorio.

**Todavía no envía ningún mensaje.**

- Fase 1 (hecha): descarga los datos de Limenka a tablas propias y permite consultarlos.
- Fase 2 (hecha): reglas de la metodología, lista del día, motivo de cada exclusión y revisión manual de 100 casos.
- Fase 3 (pendiente): envío a través de WAB, apagado hasta que alguien lo encienda.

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
- La lista es del siguiente día hábil (lunes a viernes). **No conoce los días festivos.**
- La revisión guarda una copia de cada decisión, así que no cambia aunque se vuelva a calcular.

## La interfaz

React con [shadcn/ui](https://ui.shadcn.com/) sobre Base UI y Tailwind 4. El servidor solo entrega los archivos ya construidos, por eso estas librerías van en `devDependencies`.

- **Los componentes de `web/src/components/ui` son nuestros**: shadcn los copia al repositorio. Para agregar uno: `npx shadcn@latest add <nombre>` (dentro del contenedor de Node). Después hay que traducir sus textos en inglés y quitar los que no se usen.
- **Los colores están en `web/src/tema.css`**, en claro y oscuro. En las pantallas se usan sus nombres (`bg-primary`, `text-muted-foreground`), nunca un color suelto. `primary` marca a quien entra y el gris a quien queda fuera.
- `piezas.tsx` y `Tabla.tsx` tienen lo que comparten las pantallas: página, avisos, filtros, panel lateral y tabla. Las columnas de la tabla se ocultan según el ancho que tenga, no según la ventana.
- Filtros, orden y página viven en la dirección, así que un enlace abre la misma vista.
- La política de seguridad solo permite archivos propios: nada de fuentes, scripts ni imágenes de otros sitios.

## Desplegar en Coolify

1. Nueva aplicación desde este repositorio, rama `main`, build pack **Docker Compose**, *base directory* `/`.
2. Variables (ver `.env.example`): `BD_CLAVE`, `CLAVE_CIFRADO`, `ADMIN_USUARIO`, `ADMIN_CLAVE`.
3. Dominio en el servicio `remarketing`, con el puerto 4000: `https://<subdominio>:4000` (ese puerto es el interno; se entra por HTTPS normal).

Después, entra y guarda el token de Limenka en la pantalla. Se cifra con `CLAVE_CIFRADO` y nunca se vuelve a mostrar. Si esa clave cambia, hay que guardar el token otra vez. Cambiar `ADMIN_CLAVE` cierra todas las sesiones.

Respalda el volumen `remarketing_bd`: los "No contactar" puestos a mano, las revisiones, los ajustes y los ausentes solo existen ahí. Lo demás se puede volver a bajar.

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

Las pruebas usan un Limenka simulado con datos inventados. Nunca agregues respuestas reales, tokens ni datos de personas.

| Carpeta | Contenido |
|---|---|
| `servidor/limenka` | Cliente del endpoint, tramos, motor de descarga y guardado |
| `servidor/seleccion` | Teléfonos, equipos, lectura de notas, reglas y cálculo |
| `servidor/rutas` | API de la pantalla |
| `servidor/migraciones` | SQL en orden; se aplica solo al arrancar |
| `web/src` | Interfaz |
| `pruebas` | Unidad, motor, API, reglas y selección |
