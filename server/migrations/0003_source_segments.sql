-- A span of a source attributed to one speaker. Quotes are checked against its text.
create table source_segment (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references source (id),
  ordinal integer not null,
  speaker_role text not null check (speaker_role in ('prospect', 'us', 'unknown')),
  speaker_label text,
  text text not null,
  start_char integer not null,
  end_char integer not null,
  unique (source_id, ordinal)
);
