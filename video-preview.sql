begin;
-- Read up to one MiB of a published video. Uploads and photo access stay unchanged.
create or replace function public.memoroll_video_range(p_id uuid,p_from integer,p_to integer,p_suffix integer)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  chunk_size constant integer := 1572864;
  max_reply constant integer := 1048576;
  last_index integer;
  last_data text;
  piece text;
  total integer;
  lo integer;
  hi integer;
  at_byte integer;
  want integer;
  result bytea := ''::bytea;
begin
  select part,contents into last_index,last_data from public.memoroll_video_parts
    where memory_id=p_id order by part desc limit 1;
  if not found then
    select photo into last_data from public.memoroll_shared where id=p_id and kind='video';
    if not found then return null; end if;
    last_index:=0;
  end if;
  total:=last_index*chunk_size + octet_length(last_data)*3/4 -
    case when right(last_data,2)='==' then 2 when right(last_data,1)='=' then 1 else 0 end;
  if p_from is null and p_suffix is null then return jsonb_build_object('total',total); end if;
  lo:=case when p_suffix is not null then greatest(0,total-least(max_reply,p_suffix)) else p_from end;
  if lo<0 or lo>=total or (p_to is not null and p_to<lo) or (p_suffix is not null and p_suffix<1) then
    return jsonb_build_object('total',total,'unsatisfiable',true);
  end if;
  hi:=least(total-1,coalesce(p_to,total-1),lo+max_reply-1);
  if last_index=0 then
    result:=substring(decode(last_data,'base64') from lo+1 for hi-lo+1);
  else
    for idx in (lo/chunk_size)..(hi/chunk_size) loop
      if idx=last_index then piece:=last_data;
      else select contents into piece from public.memoroll_video_parts where memory_id=p_id and part=idx;
      end if;
      if piece is null then return null; end if;
      at_byte:=greatest(0,lo-idx*chunk_size);
      want:=least(chunk_size-1,hi-idx*chunk_size)-at_byte+1;
      result:=result||substring(decode(piece,'base64') from at_byte+1 for want);
    end loop;
  end if;
  return jsonb_build_object('from',lo,'to',hi,'total',total,'data',replace(encode(result,'base64'),E'\n',''));
end;
$$;
revoke all on function public.memoroll_video_range(uuid,integer,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.memoroll_video_range(uuid,integer,integer,integer) to service_role;
commit;
