begin;

create function public.bingo_pages_index(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_token is null or octet_length(p_token) <> 64 or not exists (
    select 1 from vault.decrypted_secrets
    where name = 'bingo_pages_export_token'
      and extensions.digest(decrypted_secret, 'sha256') = extensions.digest(p_token, 'sha256')
  ) then
    raise insufficient_privilege;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object('id', g.id, 'revision', g.revision) order by g.id)
    from public.game_publications g
    where g.published and g.revision is not null
      and g.manifest->>'format' = 'bingo-publication' and g.manifest->'version' = '1'::jsonb
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.bingo_pages_index(text) from public, anon, authenticated;
grant execute on function public.bingo_pages_index(text) to anon;

commit;
