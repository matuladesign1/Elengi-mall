-- 0038 : cadeaux Elengi Live en images (sans fond, animés) à la place des emojis
-- * Chaque cadeau peut avoir une image : fichier du site (/gifts/…) ou image envoyée depuis la console (live-media/gifts/…).
-- * 13 nouveaux cadeaux en images. Les 8 cadeaux emoji restent dans la base (historique intact) mais ne sont plus proposés ;
--   la console peut les remettre en vente à tout moment.
-- Rien n'est supprimé.

alter table public.live_gift_catalog add column if not exists image_path text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'live_gift_catalog_image_path_chk') then
    alter table public.live_gift_catalog add constraint live_gift_catalog_image_path_chk
      check (image_path is null or image_path ~ '^(/gifts/|gifts/)[A-Za-z0-9_./-]{1,120}$');
  end if;
end $$;

insert into public.live_gift_catalog (key, name, description, category, coins, icon, animation, sort, image_path) values
  ('bisou', '{"fr":"Bisou","en":"Kiss","ln":"Beze","sw":"Busu"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'classic', 1, '💋', 'float', 101, '/gifts/bisou.webp'),
  ('tulipes', '{"fr":"Tulipes","en":"Tulips","ln":"Bafololo","sw":"Tulipu"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'classic', 5, '🌷', 'float', 102, '/gifts/tulipes.webp'),
  ('coeur_love', '{"fr":"Cœur LOVE","en":"LOVE heart","ln":"Motema LOVE","sw":"Moyo LOVE"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'classic', 10, '❤️', 'burst', 103, '/gifts/coeur_love.webp'),
  ('priere', '{"fr":"Bénédiction","en":"Blessing","ln":"Lipamboli","sw":"Baraka"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'classic', 20, '🙏', 'burst', 104, '/gifts/priere.webp'),
  ('sourire_diamant', '{"fr":"Sourire diamant","en":"Diamond smile","ln":"Koseka ya diama","sw":"Tabasamu la almasi"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'classic', 30, '😁', 'burst', 105, '/gifts/sourire_diamant.webp'),
  ('charmeur', '{"fr":"Charmeur","en":"Charmer","ln":"Mobendani","sw":"Mvutia"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'classic', 49, '🌹', 'burst', 106, '/gifts/charmeur.webp'),
  ('coeur_50', '{"fr":"Cœur 50","en":"Heart 50","ln":"Motema 50","sw":"Moyo 50"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'premium', 50, '💖', 'crown', 107, '/gifts/coeur_50.webp'),
  ('diamant_violet', '{"fr":"Diamant violet","en":"Purple diamond","ln":"Diama ya violet","sw":"Almasi ya zambarau"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'premium', 99, '💎', 'crown', 108, '/gifts/diamant_violet.webp'),
  ('ourson_fleurs', '{"fr":"Ourson et fleurs","en":"Teddy and flowers","ln":"Ourson na bafololo","sw":"Dubu na maua"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'premium', 199, '🧸', 'fullscreen', 109, '/gifts/ourson_fleurs.webp'),
  ('bouquet_billets', '{"fr":"Bouquet de billets","en":"Cash bouquet","ln":"Bouquet ya mbongo","sw":"Shada la pesa"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'premium', 299, '💵', 'rain', 110, '/gifts/bouquet_billets.webp'),
  ('bouquet_billets_roses', '{"fr":"Roses et billets","en":"Roses and cash","ln":"Bafololo na mbongo","sw":"Waridi na pesa"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'premium', 499, '💐', 'rain', 111, '/gifts/bouquet_billets_roses.webp'),
  ('caddie_coeurs', '{"fr":"Caddie de cœurs","en":"Cart of hearts","ln":"Caddie ya mitema","sw":"Toroli la mioyo"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'premium', 699, '🛒', 'fullscreen', 112, '/gifts/caddie_coeurs.webp'),
  ('camion_coeurs', '{"fr":"Camion de cœurs","en":"Truck of hearts","ln":"Camion ya mitema","sw":"Lori la mioyo"}', '{"fr":"Cadeau animé","en":"Animated gift","ln":"Likabo oyo eningana","sw":"Zawadi inayosonga"}', 'premium', 999, '🚚', 'rocket', 113, '/gifts/camion_coeurs.webp')
on conflict (key) do nothing;

update public.live_gift_catalog set active = false, updated_at = now()
 where key in ('coeur', 'rose', 'etoile', 'diamant', 'couronne', 'fusee', 'trophee', 'pluie_or') and image_path is null and active;

-- Images de cadeaux envoyées depuis la console (équipe Elengi Live)
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'live_media_gifts_admin_write') then
    create policy live_media_gifts_admin_write on storage.objects for insert to authenticated
      with check (bucket_id = 'live-media' and name like 'gifts/%' and (select private.has_permission('live.manage')));
    create policy live_media_gifts_admin_update on storage.objects for update to authenticated
      using (bucket_id = 'live-media' and name like 'gifts/%' and (select private.has_permission('live.manage')));
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.coin_shop()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg jsonb := private.live_cfg(); w public.coin_wallets;
begin
  select * into w from public.coin_wallets where user_id = auth.uid();
  return jsonb_build_object(
    'coins_per_usd', (cfg->>'coins_per_usd')::numeric, 'cdf_per_usd', (cfg->>'cdf_per_usd')::numeric,
    'custom_min_coins', (cfg->>'custom_min_coins')::int, 'custom_max_coins', (cfg->>'custom_max_coins')::int,
    'wallet', jsonb_build_object('purchased', coalesce(w.purchased, 0), 'promo', coalesce(w.promo, 0), 'total', coalesce(w.purchased, 0) + coalesce(w.promo, 0)),
    'packs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'coins', coins, 'price', price, 'currency', currency, 'label', label) order by sort, coins)
                       from public.coin_packs where active), '[]'::jsonb),
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'key', key, 'name', name, 'description', description, 'category', category,
                         'coins', coins, 'icon', icon, 'image_path', image_path, 'is_new', created_at > now() - interval '21 days', 'animation', animation, 'usd', private.coins_usd(coins, cfg)) order by sort, coins)
                       from public.live_gift_catalog where active), '[]'::jsonb),
    'open_orders', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'number', number, 'coins', coins, 'amount', amount, 'currency', currency, 'created_at', created_at) order by created_at desc)
                       from public.coin_orders where user_id = auth.uid() and status = 'open' and created_at > now() - interval '7 days'), '[]'::jsonb),
    'bank', (select value from public.platform_settings where key = 'bank_transfer_details'),
    'methods', coalesce((select value from public.platform_settings where key = 'accepted_payment_methods'), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION public.live_send_gift(p_stream uuid, p_gift uuid, p_qty integer, p_idem text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.live_streams; c public.live_gift_catalog; w public.coin_wallets; cfg jsonb := private.live_cfg();
  v_qty int := coalesce(p_qty, 1); v_coins bigint; v_promo bigint; v_paid bigint; v_value_paid numeric; v_value_promo numeric; v_value numeric;
  v_pct numeric; v_comm numeric; v_net numeric; v_id uuid; v_name text; v_avatar text; v_exist public.live_gifts;
begin
  if auth.uid() is null then raise exception 'Connectez-vous pour envoyer un cadeau' using errcode = '42501'; end if;
  if coalesce(char_length(p_idem), 0) < 8 then raise exception 'Identifiant d''envoi manquant' using errcode = '22023'; end if;
  select * into v_exist from public.live_gifts where idem_key = p_idem;
  if found then return jsonb_build_object('id', v_exist.id, 'duplicate', true); end if;
  if v_qty < 1 or v_qty > 99 then raise exception 'Quantité invalide' using errcode = '22023'; end if;
  select * into s from public.live_streams where id = p_stream;
  if not found or not private.live_visible(s) then raise exception 'Live introuvable' using errcode = '22023'; end if;
  if s.status not in ('live', 'paused') then raise exception 'Le live est terminé' using errcode = '22023'; end if;
  if private.is_store_member(s.store_id) then raise exception 'Vous ne pouvez pas vous envoyer de cadeau' using errcode = '22023'; end if;
  if exists (select 1 from public.live_blocks b where b.store_id = s.store_id and b.user_id = auth.uid()) then
    raise exception 'La boutique ne vous permet plus d''interagir avec ses lives' using errcode = '42501';
  end if;
  select * into c from public.live_gift_catalog where id = p_gift and active;
  if not found then raise exception 'Cadeau indisponible' using errcode = '22023'; end if;
  v_coins := c.coins::bigint * v_qty;
  -- détection d'opérations suspectes : plus de 30 envois par minute ou plus de 20 000 pièces par heure
  if (select count(*) from public.live_gifts where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 30
     or (select coalesce(sum(coins), 0) from public.live_gifts where sender_id = auth.uid() and created_at > now() - interval '1 hour') + v_coins > 20000 then
    perform private.notify_permission('live.manage', 'live_suspicious', 'Envois de cadeaux inhabituels', 'Compte ' || auth.uid()::text, jsonb_build_object('user_id', auth.uid(), 'stream_id', s.id));
    raise exception 'Trop d''envois en peu de temps : réessayez dans quelques minutes' using errcode = '22023';
  end if;
  select * into w from public.coin_wallets where user_id = auth.uid() for update;
  if coalesce(w.purchased, 0) + coalesce(w.promo, 0) < v_coins then
    raise exception 'Solde insuffisant : il vous faut % pièces E', v_coins using errcode = '22023', hint = 'coins';
  end if;
  -- les pièces offertes partent en premier
  v_promo := least(coalesce(w.promo, 0), v_coins); v_paid := v_coins - v_promo;
  v_value_paid := private.coins_usd(v_paid, cfg);
  v_value_promo := case when coalesce((cfg->>'promo_coins_earn')::boolean, true) then private.coins_usd(v_promo, cfg) else 0 end;
  v_value := v_value_paid + v_value_promo;
  v_pct := least(greatest(coalesce((cfg->>'gift_commission_pct')::numeric, 30), 0), 100);
  v_comm := round(v_value * v_pct / 100, 2); v_net := v_value - v_comm;
  insert into public.live_gifts (stream_id, store_id, sender_id, gift_id, qty, coins, coins_purchased, coins_promo, value_usd, commission_pct, commission_usd, net_usd,
    available_at, idem_key)
  values (s.id, s.store_id, auth.uid(), c.id, v_qty, v_coins, v_paid, v_promo, v_value, v_pct, v_comm, v_net,
    now() + make_interval(days => coalesce((cfg->>'hold_days')::int, 7)), p_idem)
  returning id into v_id;
  perform private.coin_move(auth.uid(), 'gift_sent', -v_paid, -v_promo, v_id, c.key || ' × ' || v_qty);
  if v_value > 0 then
    perform private.fin_post('live_gift', 'gift:' || v_id, 'USD', 'Cadeau Live ' || c.key || ' × ' || v_qty, null, s.store_id, jsonb_build_array(
      jsonb_build_object('account', private.fin_account('coins_liability', 'USD'), 'amount', v_value_paid),
      jsonb_build_object('account', private.fin_account('promo_expense', 'USD'), 'amount', v_value_promo),
      jsonb_build_object('account', private.fin_account('live_revenue', 'USD'), 'amount', -v_comm),
      jsonb_build_object('account', private.fin_account('seller_live_pending', 'USD', s.store_id), 'amount', -v_net)), 'live_gifts', v_id);
  end if;
  update public.live_streams set gifts_count = gifts_count + v_qty, gifts_coins = gifts_coins + v_coins, gifts_net_usd = gifts_net_usd + v_net where id = s.id;
  select full_name, avatar_path into v_name, v_avatar from public.profiles where id = auth.uid();
  insert into public.live_messages (stream_id, user_id, author, avatar_path, kind, body, data)
  values (s.id, auth.uid(), coalesce(v_name, 'Client'), v_avatar, 'gift', c.icon,
          jsonb_build_object('gift_key', c.key, 'name', c.name, 'icon', c.icon, 'image_path', c.image_path, 'category', c.category, 'animation', c.animation, 'qty', v_qty, 'coins', v_coins));
  select * into w from public.coin_wallets where user_id = auth.uid();
  return jsonb_build_object('id', v_id, 'coins', v_coins, 'wallet', jsonb_build_object('purchased', w.purchased, 'promo', w.promo, 'total', w.purchased + w.promo));
end $function$;
