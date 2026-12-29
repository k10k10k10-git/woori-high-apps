-- 운영 적용 전 함수 이름이 비어 있는지 확인한다.
begin;

create function api.hs_retreat_class_options(p_year smallint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(
    left(c.service, 1) || '-' || (c.grade - 9)::text || '-' || parsed.parts[2],
    jsonb_build_object('teacher', array_to_string(core.class_homeroom_names(c.id), '·'))
  ), '{}'::jsonb)
  from core.classes c
  join core.departments d on d.id = c.department_id
  cross join lateral regexp_match(c.name, '^([1-3])학년[[:space:]]+([1-9][0-9]?)반$') as parsed(parts)
  where d.code = 'bundang-high' and d.active
    and c.year = p_year and p_year >= 2027
    and c.kind = 'regular' and c.service in ('1부', '2부')
    and parsed.parts[1] = (c.grade - 9)::text;
$$;

revoke all on function api.hs_retreat_class_options(smallint) from public, anon, authenticated;
grant execute on function api.hs_retreat_class_options(smallint) to service_role;
notify pgrst, 'reload schema';

commit;
