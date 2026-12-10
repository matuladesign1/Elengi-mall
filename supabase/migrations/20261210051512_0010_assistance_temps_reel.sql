-- Elengi Mall · 0010 · Assistance : la console voit arriver les nouvelles demandes en temps réel
-- (les règles RLS de support_tickets s'appliquent aussi au temps réel : seuls le demandeur et l'équipe d'assistance les reçoivent).
alter publication supabase_realtime add table public.support_tickets;
