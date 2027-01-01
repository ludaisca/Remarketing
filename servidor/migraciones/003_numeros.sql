-- Usuarios, números de WhatsApp conectados directo a Meta y lo que llega por
-- ellos. Todavía no hay envíos a clientes.

create table usuarios (
  id         integer generated always as identity primary key,
  usuario    text not null unique check (usuario = lower(usuario)),
  nombre     text not null,
  clave      text not null,
  permiso    text not null check (permiso in ('administrador', 'editor', 'lectura')),
  activo     boolean not null default true,
  creado_en  timestamptz not null default now()
);
-- null: la cuenta de administrador que se define en el servidor.
alter table sesiones add column usuario_id integer references usuarios (id) on delete cascade;

-- Una App de Meta. Con un solo token puede manejar varias cuentas de WhatsApp.
create table meta_apps (
  id               integer generated always as identity primary key,
  app_id           text not null unique,
  nombre           text not null,
  secreto_cifrado  text not null,
  token_cifrado    text not null,
  -- null = no vence.
  vence_en         timestamptz,
  -- Final de la dirección a la que Meta manda los avisos, y la palabra con la
  -- que Meta comprueba que la dirección es nuestra.
  ruta             text not null unique,
  verificacion     text not null,
  verificada_en    timestamptz,
  ultimo_aviso_en  timestamptz,
  problema         text,
  creada_en        timestamptz not null default now()
);

create table numeros (
  -- El identificador que le da Meta (Phone Number ID).
  id                text primary key,
  app               integer not null references meta_apps (id),
  waba_id           text not null,
  waba              text,
  telefono          text not null,
  nombre            text,
  alias             text,
  -- A quién le escribirá: lead, oportunidad o cliente.
  segmentos         text[] not null default '{}',
  estado            text,
  calidad           text,
  estado_nombre     text,
  limite            text,
  activo            boolean not null default true,
  problema          text,
  revisado_en       timestamptz,
  conectado_en      timestamptz not null default now()
);
create index on numeros (waba_id);

create table mensajes (
  -- El identificador de WhatsApp: el mismo aviso puede llegar varias veces.
  id            text primary key,
  numero_id     text not null references numeros (id),
  -- Diez dígitos si es de México.
  telefono      text not null,
  nombre        text,
  entra         boolean not null,
  tipo          text not null,
  texto         text,
  responde_a    text,
  baja          boolean not null default false,
  prueba        boolean not null default false,
  estado        text check (estado in ('aceptado', 'enviado', 'entregado', 'leido', 'fallido')),
  error         text,
  fecha         timestamptz not null,
  entregado_en  timestamptz,
  leido_en      timestamptz,
  recibido_en   timestamptz not null default now()
);
create index on mensajes (numero_id, telefono, fecha desc);
create index on mensajes (fecha desc) where entra;

alter table bloqueos drop constraint bloqueos_origen_check;
alter table bloqueos add constraint bloqueos_origen_check check (origen in ('nota', 'persona', 'respuesta', 'importado'));

-- Último mensaje de campaña que recibió cada teléfono desde otro sistema.
create table envios_previos (
  telefono  text primary key,
  dia       date not null
);
