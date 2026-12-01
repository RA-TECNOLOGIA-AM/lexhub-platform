-- =============================================================================
-- Tema do mês: nas datas comemorativas o hub veste o tema da data (lib/seasons.ts no front).
-- Durante o evento o tema da data é o padrão. Quem escolhe outro tema na Aparência dispensa SÓ
-- aquela ocorrência (ex.: 'natal-2026'); a próxima data volta a ser o padrão. Fica na conta, como o resto.
--   * app.profiles.theme_dismissed: 'evento-ano' dispensado; nulo = nenhum (o tema da data vale).
--     O banco só confere o formato; os eventos vivem no front (lib/seasons.ts).
--   * api.set_my_appearance ganha p_dismissed (default null): grava os 5 campos de uma vez.
-- O /me (API) lê a coluna e devolve user.appearance.dismissed.
-- Teste: supabase/tests/tema_sazonal_test.sql (termina com rollback).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Coluna
-- ---------------------------------------------------------------------------
alter table app.profiles
    add column theme_dismissed text check (theme_dismissed ~ '^[a-z]{1,20}-[0-9]{4}$');

-- ---------------------------------------------------------------------------
-- 2. Salvar a própria aparência (agora com o evento dispensado)
-- ---------------------------------------------------------------------------
drop function api.set_my_appearance(text, text, text, text);

create function api.set_my_appearance(
    p_mode text,
    p_light text,
    p_dark text,
    p_accent text,
    p_dismissed text default null
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    v_uid uuid := auth.uid();
begin
    if v_uid is null then
        raise exception using errcode = '42501', message = 'Entre para salvar a aparência.';
    end if;

    insert into app.profiles (user_id, theme_mode, theme_light, theme_dark, theme_accent, theme_dismissed, updated_at)
    values (v_uid, p_mode, p_light, p_dark, p_accent, p_dismissed, now())
    on conflict (user_id) do update
        set theme_mode     = excluded.theme_mode,
            theme_light    = excluded.theme_light,
            theme_dark     = excluded.theme_dark,
            theme_accent   = excluded.theme_accent,
            theme_dismissed = excluded.theme_dismissed,
            updated_at     = now();
end;
$$;

revoke all on function api.set_my_appearance(text, text, text, text, text) from public, anon;
grant execute on function api.set_my_appearance(text, text, text, text, text) to authenticated;
