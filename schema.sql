create table if not exists public.memoroll (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 title text not null check (char_length(title) between 1 and 70),
 memory_date date not null,
 description text not null check (char_length(description) between 1 and 600),
 author text not null check (char_length(author) between 1 and 40),
 photo text not null check (char_length(photo) <= 1200000)
);
create index if not exists memoroll_feed on public.memoroll (created_at desc, id desc);
alter table public.memoroll enable row level security;
-- The old album is a recovery copy, not an API resource.
revoke all on table public.memoroll from public, anon, authenticated, service_role;

-- Public album: separate storage, no migration or exposure of invitation posts.
create table if not exists public.memoroll_shared (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 title text not null check (char_length(title) between 1 and 70),
 memory_date date not null,
 description text not null check (char_length(description) between 1 and 600),
 author text not null check (char_length(author) between 1 and 40),
 kind text not null check (kind in ('photo','video')),
 photo text not null check (
   char_length(photo) between 16 and case kind when 'video' then 2796204 else 1200000 end
 )
);
create index if not exists memoroll_shared_feed on public.memoroll_shared (created_at desc, id desc);
alter table public.memoroll_shared enable row level security;
revoke all on table public.memoroll_shared from public, anon, authenticated, service_role;
grant select, insert, delete on table public.memoroll_shared to service_role;

-- Global storage and burst caps, scope limited to the new public table.
create or replace function public.memoroll_shared_check_capacity() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(892137992);
  if (select pg_catalog.count(*) from public.memoroll_shared) >= 80
     or (select pg_catalog.count(*) from public.memoroll_shared
          where created_at >= pg_catalog.now() - interval '1 hour') >= 20 then
    raise exception using errcode = 'MO429', message = 'Memoroll capacity reached';
  end if;
  return new;
end;
$$;
revoke all on function public.memoroll_shared_check_capacity() from public, anon, authenticated;

create or replace trigger memoroll_shared_capacity before insert on public.memoroll_shared
for each row execute function public.memoroll_shared_check_capacity();
