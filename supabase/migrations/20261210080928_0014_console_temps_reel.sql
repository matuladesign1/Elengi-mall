-- Console globale : les compteurs se mettent à jour en direct quand ces tables changent.
-- Le temps réel applique la RLS de chaque abonné : une personne ne reçoit que les lignes qu'elle peut lire.
do $$
declare t text;
begin
  foreach t in array array['payments','disputes','orders','stores','refunds'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
