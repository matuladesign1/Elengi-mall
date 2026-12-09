-- Elengi Mall · 0006 · Commande directe depuis le panier : prix recalculés par la base à partir des paliers
create or replace function public.checkout_store_cart(p_store uuid, p_address jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_order uuid; v_cur text; v_sub numeric(14,2) := 0; v_rate numeric;
  v_price numeric(14,2); v_owner uuid; v_n int := 0; r record;
begin
  if v_uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  select owner_id into v_owner from public.stores where id = p_store and status = 'verified';
  if not found then raise exception 'Boutique indisponible' using errcode = '22023'; end if;
  if private.is_store_member(p_store) then raise exception 'C''est votre propre boutique' using errcode = '22023'; end if;
  select coalesce((value #>> '{}')::numeric, 0) into v_rate from public.platform_settings where key = 'commission_rate';
  v_rate := coalesce(v_rate, 0);
  for r in select ci.qty, p.id as product_id, p.title, p.moq, p.currency, p.status
             from public.cart_items ci join public.products p on p.id = ci.product_id
            where ci.user_id = v_uid and p.store_id = p_store order by ci.created_at loop
    if r.status <> 'published' then raise exception '« % » n''est plus disponible', r.title using errcode = '22023'; end if;
    if r.qty < r.moq then raise exception 'Commande minimale pour « % » : %', r.title, r.moq using errcode = '22023'; end if;
    if v_cur is null then v_cur := r.currency;
    elsif v_cur <> r.currency then raise exception 'Produits en devises différentes : commandez-les séparément' using errcode = '22023'; end if;
    v_price := null;
    select unit_price into v_price from public.price_tiers where product_id = r.product_id and min_qty <= r.qty order by min_qty desc limit 1;
    if v_price is null then raise exception 'Prix indisponible pour « % »', r.title using errcode = '22023'; end if;
    if v_order is null then
      insert into public.orders (buyer_id, store_id, currency, subtotal, total, commission_rate, shipping_address)
      values (v_uid, p_store, v_cur, 0, 0, v_rate, coalesce(p_address, '{}'::jsonb)) returning id into v_order;
    end if;
    insert into public.order_items (order_id, product_id, description, quantity, unit_price) values (v_order, r.product_id, r.title, r.qty, v_price);
    v_sub := v_sub + round(r.qty * v_price, 2); v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Votre panier ne contient aucun produit de cette boutique' using errcode = '22023'; end if;
  update public.orders set subtotal = v_sub, total = v_sub, commission_amount = round(v_sub * v_rate, 2) where id = v_order;
  delete from public.cart_items ci using public.products p where ci.product_id = p.id and ci.user_id = v_uid and p.store_id = p_store;
  perform private.notify(v_owner, 'order_created', 'Nouvelle commande', null, jsonb_build_object('order_id', v_order));
  return v_order;
end $$;

revoke execute on function public.checkout_store_cart(uuid, jsonb) from public, anon;
grant execute on function public.checkout_store_cart(uuid, jsonb) to authenticated;
