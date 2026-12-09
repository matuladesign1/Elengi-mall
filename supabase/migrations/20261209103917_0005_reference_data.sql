-- Elengi Mall · 0005 · Données de référence : langues, devises, pays, rôles, permissions, catégories, réglages
-- Les traductions lingala et swahili sont une première version à faire relire par des locuteurs natifs.

insert into public.languages (code, name, sort) values
  ('fr', 'Français', 1), ('en', 'English', 2), ('ln', 'Lingála', 3), ('sw', 'Kiswahili', 4)
on conflict (code) do nothing;

insert into public.currencies (code, name, decimals) values
  ('USD', '{"fr":"Dollar américain","en":"US dollar","ln":"Dolare ya Amerika","sw":"Dola ya Marekani"}', 2),
  ('CDF', '{"fr":"Franc congolais","en":"Congolese franc","ln":"Falanga ya Kongo","sw":"Faranga ya Kongo"}', 2),
  ('XAF', '{"fr":"Franc CFA (CEMAC)","en":"CFA franc (CEMAC)","ln":"Falanga CFA (CEMAC)","sw":"Faranga CFA (CEMAC)"}', 0),
  ('XOF', '{"fr":"Franc CFA (UEMOA)","en":"CFA franc (WAEMU)","ln":"Falanga CFA (UEMOA)","sw":"Faranga CFA (UEMOA)"}', 0),
  ('AOA', '{"fr":"Kwanza","en":"Kwanza","ln":"Kwanza","sw":"Kwanza"}', 2),
  ('EUR', '{"fr":"Euro","en":"Euro","ln":"Ero","sw":"Yuro"}', 2),
  ('KES', '{"fr":"Shilling kényan","en":"Kenyan shilling","ln":"Shilingi ya Kenya","sw":"Shilingi ya Kenya"}', 2),
  ('TZS', '{"fr":"Shilling tanzanien","en":"Tanzanian shilling","ln":"Shilingi ya Tanzania","sw":"Shilingi ya Tanzania"}', 2),
  ('UGX', '{"fr":"Shilling ougandais","en":"Ugandan shilling","ln":"Shilingi ya Uganda","sw":"Shilingi ya Uganda"}', 0),
  ('RWF', '{"fr":"Franc rwandais","en":"Rwandan franc","ln":"Falanga ya Rwanda","sw":"Faranga ya Rwanda"}', 0),
  ('CNY', '{"fr":"Yuan","en":"Yuan","ln":"Yuan","sw":"Yuan"}', 2)
on conflict (code) do nothing;

insert into public.countries (code, name, currency, phone_prefix, region, enabled) values
  ('CD', '{"fr":"RD Congo","en":"DR Congo","ln":"Kongo-Kinshasa","sw":"Kongo (DRC)"}', 'CDF', '+243', 'central', true),
  ('CG', '{"fr":"Congo-Brazzaville","en":"Republic of the Congo","ln":"Kongo-Brazzaville","sw":"Kongo-Brazzaville"}', 'XAF', '+242', 'central', false),
  ('AO', '{"fr":"Angola","en":"Angola","ln":"Angola","sw":"Angola"}', 'AOA', '+244', 'southern', false),
  ('CM', '{"fr":"Cameroun","en":"Cameroon","ln":"Kamerun","sw":"Kamerun"}', 'XAF', '+237', 'central', false),
  ('GA', '{"fr":"Gabon","en":"Gabon","ln":"Gabon","sw":"Gabon"}', 'XAF', '+241', 'central', false),
  ('RW', '{"fr":"Rwanda","en":"Rwanda","ln":"Rwanda","sw":"Rwanda"}', 'RWF', '+250', 'east', false),
  ('UG', '{"fr":"Ouganda","en":"Uganda","ln":"Uganda","sw":"Uganda"}', 'UGX', '+256', 'east', false),
  ('KE', '{"fr":"Kenya","en":"Kenya","ln":"Kenya","sw":"Kenya"}', 'KES', '+254', 'east', false),
  ('TZ', '{"fr":"Tanzanie","en":"Tanzania","ln":"Tanzania","sw":"Tanzania"}', 'TZS', '+255', 'east', false),
  ('SN', '{"fr":"Sénégal","en":"Senegal","ln":"Senegale","sw":"Senegal"}', 'XOF', '+221', 'west', false),
  ('CI', '{"fr":"Côte d''Ivoire","en":"Côte d''Ivoire","ln":"Côte d''Ivoire","sw":"Ivory Coast"}', 'XOF', '+225', 'west', false),
  ('CN', '{"fr":"Chine","en":"China","ln":"Shine","sw":"China"}', 'CNY', '+86', 'asia', false)
on conflict (code) do nothing;

insert into public.roles (key, name, is_staff, sort) values
  ('super_admin', '{"fr":"Super administrateur","en":"Super administrator"}', true, 1),
  ('admin', '{"fr":"Administrateur","en":"Administrator"}', true, 2),
  ('moderator', '{"fr":"Modération","en":"Moderator"}', true, 3),
  ('finance', '{"fr":"Finance","en":"Finance"}', true, 4),
  ('support', '{"fr":"Assistance clients","en":"Customer support"}', true, 5),
  ('logistics', '{"fr":"Logistique","en":"Logistics"}', true, 6),
  ('courier', '{"fr":"Livreur","en":"Courier"}', false, 7),
  ('seller', '{"fr":"Vendeur","en":"Seller"}', false, 8),
  ('buyer', '{"fr":"Acheteur","en":"Buyer"}', false, 9)
on conflict (key) do nothing;

insert into public.permissions (key, description) values
  ('dashboard.read', 'Voir le tableau de bord'),
  ('users.read', 'Voir les utilisateurs'),
  ('users.manage', 'Suspendre ou réactiver des comptes'),
  ('roles.manage', 'Attribuer ou retirer des rôles'),
  ('sellers.read', 'Voir les boutiques et leurs informations privées'),
  ('sellers.verify', 'Vérifier les boutiques et documents KYC'),
  ('catalog.manage', 'Gérer les catégories'),
  ('catalog.moderate', 'Publier ou refuser des produits, modérer les avis'),
  ('messages.moderate', 'Examiner les messages signalés'),
  ('quotes.read', 'Voir les demandes de devis et devis'),
  ('orders.read', 'Voir les commandes'),
  ('orders.manage', 'Gérer le cycle des commandes'),
  ('payments.read', 'Voir paiements, reversements et remboursements'),
  ('payments.manage', 'Confirmer des virements, traiter remboursements et reversements'),
  ('disputes.manage', 'Traiter les litiges'),
  ('marketing.manage', 'Gérer coupons et campagnes'),
  ('support.manage', 'Traiter les tickets d''assistance'),
  ('settings.manage', 'Gérer devises, taux, pays et réglages'),
  ('audit.read', 'Consulter le journal d''audit')
on conflict (key) do nothing;

insert into public.role_permissions (role_key, permission_key)
select 'admin', key from public.permissions
union all select 'moderator', unnest(array['dashboard.read','users.read','sellers.read','sellers.verify','catalog.moderate','messages.moderate','quotes.read','orders.read'])
union all select 'finance', unnest(array['dashboard.read','orders.read','quotes.read','payments.read','payments.manage','disputes.manage'])
union all select 'support', unnest(array['dashboard.read','users.read','orders.read','quotes.read','disputes.manage','support.manage','messages.moderate'])
union all select 'logistics', unnest(array['dashboard.read','orders.read','orders.manage'])
on conflict do nothing;

insert into public.categories (slug, name, icon, sort) values
  ('construction', '{"fr":"Matériaux de construction","en":"Construction materials","ln":"Biloko ya kotonga","sw":"Vifaa vya ujenzi"}', 'building', 1),
  ('agriculture-alimentation', '{"fr":"Agriculture et alimentation","en":"Agriculture & food","ln":"Bilanga mpe bilei","sw":"Kilimo na chakula"}', 'leaf', 2),
  ('telephones-electronique', '{"fr":"Téléphones et électronique","en":"Phones & electronics","ln":"Batelefone mpe biloko ya kura","sw":"Simu na elektroniki"}', 'phone', 3),
  ('mode-textile', '{"fr":"Mode et textile","en":"Fashion & textiles","ln":"Bilamba mpe ntoko","sw":"Mitindo na nguo"}', 'shirt', 4),
  ('beaute-soins', '{"fr":"Beauté et soins","en":"Beauty & personal care","ln":"Kitoko mpe bobateli nzoto","sw":"Urembo na utunzaji"}', 'sparkle', 5),
  ('maison-cuisine', '{"fr":"Maison et cuisine","en":"Home & kitchen","ln":"Ndako mpe kuku","sw":"Nyumbani na jikoni"}', 'home', 6),
  ('energie-solaire', '{"fr":"Énergie et solaire","en":"Energy & solar","ln":"Nguya mpe moyi","sw":"Nishati na sola"}', 'sun', 7),
  ('auto-pieces', '{"fr":"Véhicules et pièces auto","en":"Vehicles & auto parts","ln":"Mituka mpe biteni","sw":"Magari na vipuri"}', 'car', 8),
  ('machines-industrie', '{"fr":"Machines et industrie","en":"Machinery & industry","ln":"Masini mpe bizaleli","sw":"Mashine na viwanda"}', 'gear', 9),
  ('sante-medical', '{"fr":"Santé et matériel médical","en":"Health & medical","ln":"Bokolongono mpe minganga","sw":"Afya na vifaa tiba"}', 'cross', 10),
  ('bureau-papeterie', '{"fr":"Bureau et papeterie","en":"Office & stationery","ln":"Biro mpe mikanda","sw":"Ofisi na vifaa vya maandishi"}', 'paper', 11),
  ('emballage', '{"fr":"Emballage","en":"Packaging","ln":"Bizipeli","sw":"Vifungashio"}', 'box', 12)
on conflict (slug) do nothing;

-- Réglages : la commission est à fixer par la direction dans la console (0 tant qu'elle n'est pas décidée)
insert into public.platform_settings (key, value) values
  ('commission_rate', '0'),
  ('vat_rate_cd', '0.16'),
  ('support_email', 'null')
on conflict (key) do nothing;

insert into private.bootstrap_admins (email) values ('omalbac@gmail.com') on conflict do nothing;
revoke all on private.bootstrap_admins from public;
