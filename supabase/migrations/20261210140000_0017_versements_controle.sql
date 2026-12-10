-- 0017 · Versements aux vendeurs : contrôle complet de la libération
-- Ferme trois failles laissées par la garde de 0016 :
--   · un versement dont le taux de change vers l'USD est inconnu passait la garde sans seconde validation ;
--   · un membre de l'équipe pouvait modifier directement le montant d'un versement, puis le marquer versé sans seconde validation ;
--   · un versement en séquestre pouvait devenir libérable avant la livraison de la commande.
-- Désormais l'équipe ne change que le statut d'un versement. « Versé » n'est possible que depuis « libérable », avec une
-- demande approuvée portant la même référence (payout_release_request / payout_release_decide), validée par une seconde
-- personne au-delà du seuil ou quand l'équivalent en USD est inconnu. Un versement versé ne change plus.

-- 1. L'équipe ne modifie plus que le statut (la règle payouts_update exige toujours la permission payments.manage)
revoke update on public.payouts from anon, authenticated;
grant update (status) on public.payouts to authenticated;

-- 2. Garde appliquée à chaque modification d'un versement, quelle que soit son origine
create or replace function private.guard_payout_release() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim numeric; usd numeric; v_order text;
begin
  if old.status = 'released' then
    if new is distinct from old then
      raise exception 'Un versement déjà versé ne peut plus être modifié' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.status = 'releasable' and old.status = 'held' then
    select o.status::text into v_order from public.orders o where o.id = new.order_id;
    if v_order is null or v_order not in ('delivered', 'completed') then
      raise exception 'La commande doit être livrée avant que le montant du vendeur devienne libérable' using errcode = '22023';
    end if;
  end if;
  if new.status = 'released' then
    if old.status <> 'releasable' then
      raise exception 'Seul un versement libérable peut être marqué versé' using errcode = '22023';
    end if;
    lim := private.payout_dual_limit();
    usd := private.to_usd(new.amount, new.currency);
    if not exists (select 1 from public.payout_releases r
                   where r.payout_id = new.id and r.status = 'approved' and r.reference = new.provider_ref
                     and r.decided_by is not null
                     and (r.decided_by <> r.requested_by or coalesce(usd, lim) < lim)) then
      raise exception 'Double validation requise : ce versement doit être validé par une seconde personne (Finances → Validation des retraits)' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists payouts_guard_release on public.payouts;
create trigger payouts_guard_release before update on public.payouts for each row execute function private.guard_payout_release();

-- 3. Demande de libération : un équivalent USD inconnu compte comme « au-delà du seuil » (seconde validation)
create or replace function public.payout_release_request(p_payout uuid, p_reference text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare po public.payouts; ref text := nullif(trim(coalesce(p_reference, '')), ''); v_id uuid; lim numeric := private.payout_dual_limit();
begin
  if not private.has_permission('payments.manage') then raise exception 'Permission refusée' using errcode = '42501'; end if;
  if ref is null or char_length(ref) < 4 then raise exception 'Saisissez la référence du virement effectué' using errcode = '22023'; end if;
  select * into po from public.payouts where id = p_payout for update;
  if not found then raise exception 'Versement introuvable' using errcode = '22023'; end if;
  if po.status <> 'releasable' then raise exception 'Ce versement n''est pas libérable' using errcode = '22023'; end if;
  if exists (select 1 from public.payout_releases where payout_id = p_payout and status = 'pending') then
    raise exception 'Une demande est déjà en attente de validation pour ce versement' using errcode = '22023';
  end if;
  if coalesce(private.to_usd(po.amount, po.currency), lim) < lim then
    insert into public.payout_releases (payout_id, reference, requested_by, decided_by, decided_at, status)
    values (p_payout, ref, auth.uid(), auth.uid(), now(), 'approved') returning id into v_id;
    update public.payouts set status = 'released', released_at = now(), provider_ref = ref where id = p_payout;
    return jsonb_build_object('id', v_id, 'released', true);
  end if;
  insert into public.payout_releases (payout_id, reference, requested_by) values (p_payout, ref, auth.uid()) returning id into v_id;
  return jsonb_build_object('id', v_id, 'released', false);
end $$;
