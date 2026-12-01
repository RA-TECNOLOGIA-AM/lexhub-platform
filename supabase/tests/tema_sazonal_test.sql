-- =============================================================================
-- Teste de 20261201130000_tema_sazonal.sql. Roda numa transação e desfaz no fim (ROLLBACK).
-- Passou = nenhum ERROR (só o aviso 'OK: ...').
-- Cenário: a pessoa dispensa o Natal de 2026 (fica gravado), volta ao tema da data (nulo) e um
-- valor fora do formato evento-ano é recusado.
-- =============================================================================

begin;

insert into auth.users (id, email)
values ('00000000-0000-4000-8000-0000000000b1', 'b1.sazonal@exemplo.com');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}';
do $$
begin
    perform api.set_my_appearance('dark', 'light-github', null, null, 'natal-2026');

    -- Fora do formato evento-ano: recusado pelo check
    begin
        perform api.set_my_appearance('dark', null, null, null, 'Natal 2026');
        raise exception 'FALHOU: evento fora do formato deveria ser recusado';
    exception when check_violation then null;
    end;
end $$;

reset role;
do $$
begin
    if (select theme_dismissed from app.profiles
         where user_id = '00000000-0000-4000-8000-0000000000b1') is distinct from 'natal-2026' then
        raise exception 'FALHOU: dispensar o Natal deveria gravar natal-2026';
    end if;
end $$;

-- Volta ao tema da data (cartão "Tema do Natal"): grava nulo
set local role authenticated;
do $$
begin
    perform api.set_my_appearance('dark', 'light-github', null, null, null);
end $$;

reset role;
do $$
begin
    if (select theme_dismissed from app.profiles
         where user_id = '00000000-0000-4000-8000-0000000000b1') is not null then
        raise exception 'FALHOU: voltar ao tema da data deveria gravar nulo';
    end if;
    raise notice 'OK: tema_sazonal_test';
end $$;

rollback;
