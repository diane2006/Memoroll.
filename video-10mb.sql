begin;

create table if not exists public.memoroll_video_pending (
  id uuid primary key,
  created_at timestamptz not null default now(),
  total_bytes integer not null check (total_bytes between 2097153 and 10485760),
  details jsonb not null,
  parts text[] not null default '{}' check (cardinality(parts) <= 7)
);
create table if not exists public.memoroll_video_parts (
  memory_id uuid not null references public.memoroll_shared(id) on delete cascade,
  part integer not null check (part between 0 and 6),
  contents text not null check (char_length(contents) between 4 and 2097152),
  primary key(memory_id,part)
);
alter table public.memoroll_video_pending enable row level security;
alter table public.memoroll_video_parts enable row level security;
revoke all on public.memoroll_video_pending, public.memoroll_video_parts from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.memoroll_video_pending to service_role;
grant select, insert on public.memoroll_video_parts to service_role;

create or replace function public.memoroll_video_start(p_id uuid,p_size integer,p_details jsonb)
returns void language plpgsql set search_path='' as $$
begin
  -- Share the existing album capacity lock, without locking the gallery while files upload.
  perform pg_catalog.pg_advisory_xact_lock(892137992);
  delete from public.memoroll_video_pending where id in (
    select id from public.memoroll_video_pending where created_at < now()-interval '15 minutes' for update skip locked
  );
  if (select count(*) from public.memoroll_video_pending) >= 4
    or (select count(*) from public.memoroll_shared) >= 80
    or (select count(*) from public.memoroll_shared where created_at >= now()-interval '1 hour') >= 20
    or (select coalesce(sum(octet_length(contents)),0) from public.memoroll_video_parts) + 4*((p_size::bigint+2)/3) > 200000000
  then raise exception using errcode='MO429',message='Video capacity reached';
  end if;
  insert into public.memoroll_video_pending(id,total_bytes,details) values(p_id,p_size,p_details);
end;
$$;

create or replace function public.memoroll_video_append(p_id uuid,p_part integer,p_data text)
returns jsonb language plpgsql set search_path='' as $$
declare
  upload public.memoroll_video_pending%rowtype;
  saved public.memoroll_shared%rowtype;
  chunk_bytes constant integer := 1572864;
  last_part integer;
  actual_bytes integer;
begin
  select * into upload from public.memoroll_video_pending where id=p_id for update;
  if not found then
    -- Safe retry after the final response was lost: require the exact saved last part.
    select m.* into saved from public.memoroll_shared m where m.id=p_id and exists (
      select 1 from public.memoroll_video_parts q where q.memory_id=p_id
        and q.part=p_part and q.contents=p_data and not exists (
          select 1 from public.memoroll_video_parts later where later.memory_id=p_id and later.part>p_part
        )
    );
    if not found then raise exception using errcode='MO404',message='Upload not found'; end if;
    return jsonb_build_object('complete',true,'id',saved.id);
  end if;
  if upload.created_at < now()-interval '15 minutes' then
    raise exception using errcode='MO404',message='Upload expired';
  end if;
  last_part := (upload.total_bytes-1)/chunk_bytes;
  if p_part<0 or p_part>last_part or p_part>cardinality(upload.parts) then
    raise exception using errcode='MO400',message='Invalid part';
  end if;
  actual_bytes := least(chunk_bytes,upload.total_bytes-p_part*chunk_bytes);
  if char_length(p_data) <> ((actual_bytes+2)/3)*4
    or octet_length(decode(p_data,'base64')) <> actual_bytes then
    raise exception using errcode='MO400',message='Invalid part size';
  end if;
  if p_part<cardinality(upload.parts) then
    if upload.parts[p_part+1] <> p_data then
      raise exception using errcode='MO400',message='Part already received';
    end if;
    return jsonb_build_object('complete',false);
  end if;
  upload.parts := array_append(upload.parts,p_data);
  if p_part<last_part then
    update public.memoroll_video_pending set parts=upload.parts where id=p_id;
    return jsonb_build_object('complete',false);
  end if;
  -- Check byte budget again while finalizing; album insert also enforces its own caps.
  perform pg_catalog.pg_advisory_xact_lock(892137992);
  if (select coalesce(sum(octet_length(contents)),0) from public.memoroll_video_parts) + 4*((upload.total_bytes::bigint+2)/3) > 200000000 then
    raise exception using errcode='MO429',message='Video capacity reached';
  end if;
  insert into public.memoroll_shared(id,title,memory_date,description,author,kind,photo)
  values(p_id,upload.details->>'title',(upload.details->>'memory_date')::date,
    upload.details->>'description',upload.details->>'author','video',upload.parts[1]);
  insert into public.memoroll_video_parts(memory_id,part,contents)
    select p_id,p.ordinality-1,p.contents from unnest(upload.parts) with ordinality as p(contents,ordinality);
  delete from public.memoroll_video_pending where id=p_id;
  return jsonb_build_object('complete',true,'id',p_id);
end;
$$;

create or replace function public.memoroll_media_part(p_id uuid,p_part integer)
returns jsonb language sql stable set search_path='' as $$
  with memory as (select kind,photo from public.memoroll_shared where id=p_id),
  n as (select count(*)::integer as total from public.memoroll_video_parts where memory_id=p_id)
  select
    case when n.total>0 then (
      select jsonb_build_object('kind','video','data',contents,'total',n.total)
      from public.memoroll_video_parts where memory_id=p_id and part=p_part
    )
    when p_part=0 then jsonb_build_object('kind',memory.kind,'data',memory.photo,'total',1)
    else null end
  from memory cross join n
$$;
revoke all on function public.memoroll_video_start(uuid,integer,jsonb),
 public.memoroll_video_append(uuid,integer,text),public.memoroll_media_part(uuid,integer)
 from public, anon, authenticated, service_role;
grant execute on function public.memoroll_video_start(uuid,integer,jsonb),
 public.memoroll_video_append(uuid,integer,text),public.memoroll_media_part(uuid,integer)
 to service_role;
commit;
