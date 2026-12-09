-- Elengi Mall · 0009 · Réglages publics de la plateforme et instructions de paiement d'une commande.
-- Les réglages restent lisibles seulement par l'équipe ; ces fonctions n'en exposent que la partie destinée aux acheteurs.

create or replace function public.public_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'accepted_payment_methods', (select s.value from public.platform_settings s where s.key = 'accepted_payment_methods'),
    'order_protection', (select s.value from public.platform_settings s where s.key = 'order_protection'),
    'support_email', (select s.value from public.platform_settings s where s.key = 'support_email'));
$$;

-- Paiement d'une commande : montant, moyens acceptés, coordonnées du virement (une fois publiées par l'équipe)
-- et paiements déjà enregistrés. Réservé à l'acheteur de la commande et à l'équipe des paiements.
create or replace function public.payment_instructions(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order;
  if not found or (o.buyer_id is distinct from auth.uid() and not private.has_permission('payments.manage')) then
    raise exception 'Commande introuvable' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'order', jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'total', o.total,
                                'currency', o.currency, 'created_at', o.created_at),
    'store', (select jsonb_build_object('id', s.id, 'name', s.name) from public.stores s where s.id = o.store_id),
    'methods', (select s.value from public.platform_settings s where s.key = 'accepted_payment_methods'),
    'bank', (select case when jsonb_typeof(s.value) = 'object' then s.value end
               from public.platform_settings s where s.key = 'bank_transfer_details'),
    'support_email', (select s.value from public.platform_settings s where s.key = 'support_email'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'status', p.status, 'amount', p.amount,
                   'currency', p.currency, 'method', p.method, 'created_at', p.created_at, 'confirmed_at', p.confirmed_at)
                   order by p.created_at desc), '[]'::jsonb)
                   from public.payments p where p.order_id = o.id));
end $$;

revoke execute on function public.payment_instructions(uuid) from public, anon;
grant execute on function public.payment_instructions(uuid) to authenticated;
grant execute on function public.public_settings() to anon, authenticated;
