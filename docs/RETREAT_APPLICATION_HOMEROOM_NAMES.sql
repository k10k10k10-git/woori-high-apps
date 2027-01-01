begin;

create function api.hs_retreat_homeroom_names(p_year smallint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with bridged_classes as (
    select roster.class_key, core.class_homeroom_names(c.id) as names
    from core.classes c
    join core.departments d on d.id = c.department_id
    cross join lateral regexp_match(c.name, '^([1-3])학년[[:space:]]+([1-9][0-9]?)반$') as parsed(parts)
    cross join lateral (
      select left(c.service, 1) || '-' || (c.grade - 9)::text || '-' || parsed.parts[2] as class_key
    ) roster
    join rtdb.nodes n on n.path = 'classes/' || c.year::text || '/' || roster.class_key || '/source'
      and n.value = '"wooriteens-web"'::jsonb
    where d.code = 'bundang-high' and d.active
      and c.year = p_year and p_year >= 2027
      and c.kind = 'regular' and c.service in ('1부', '2부')
      and parsed.parts[1] = (c.grade - 9)::text
  )
  select coalesce(jsonb_object_agg(class_key, names), '{}'::jsonb)
  from bridged_classes
  where cardinality(names) > 1;
$$;

revoke all on function api.hs_retreat_homeroom_names(smallint) from public, anon, authenticated;
grant execute on function api.hs_retreat_homeroom_names(smallint) to service_role;

insert into core.emergency_stop_policy (function_name, decision, kind)
values ('hs_retreat_homeroom_names', 'stop', 'sensitive_read');

do $verify$
begin
  if not has_function_privilege('service_role', 'api.rtdb_admin_get(text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'api.hs_retreat_homeroom_names(smallint)', 'EXECUTE')
     or has_function_privilege('anon', 'api.hs_retreat_homeroom_names(smallint)', 'EXECUTE')
     or has_function_privilege('authenticated', 'api.hs_retreat_homeroom_names(smallint)', 'EXECUTE') then
    raise exception '신청서 공동 담임 조회 권한을 확인할 수 없습니다.';
  end if;
  perform api.hs_retreat_homeroom_names(extract(year from core.today())::smallint);
end;
$verify$;

notify pgrst, 'reload schema';

commit;
