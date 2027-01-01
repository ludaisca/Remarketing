-- Imágenes para los mensajes. La IA solo hace el fondo; la foto, el logo, el
-- precio y el texto los acomoda la app.

create table fondos (
  id          integer generated always as identity primary key,
  imagen      uuid not null references imagenes (id),
  indicacion  text not null,
  creado_por  text not null,
  creado_en   timestamptz not null default now()
);

create table artes (
  id              integer generated always as identity primary key,
  nombre          text not null,
  empresa         integer references empresas (id),
  equipo          integer references equipos (id),
  origen          text not null check (origen in ('compuesto', 'subido')),
  cuadrado        uuid references imagenes (id),
  horizontal      uuid references imagenes (id),
  -- Lo que hace falta para volver a abrirlo y cambiarlo; null si se subió terminado.
  receta          jsonb,
  -- El precio que se ve en la imagen, para avisar si deja de ser cierto.
  precio          numeric(12, 2),
  archivado       boolean not null default false,
  creado_por      text not null,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  check (cuadrado is not null or horizontal is not null)
);
create index on artes (cuadrado);
create index on artes (horizontal);
