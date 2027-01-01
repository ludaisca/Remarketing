-- La campana de avisos y cómo quiere ver la app cada quien.

create table novedades (
  id         bigint generated always as identity primary key,
  -- Evita contar dos veces lo mismo.
  clave      text not null unique,
  tono       text not null check (tono in ('bien', 'ojo', 'mal')),
  titulo     text not null,
  texto      text not null,
  ruta       text not null,
  creada_en  timestamptz not null default now()
);

create table preferencias (
  usuario            text primary key,
  apariencia         jsonb not null default '{}',
  -- Hasta qué novedad ya vio.
  novedades_vistas   bigint not null default 0
);
