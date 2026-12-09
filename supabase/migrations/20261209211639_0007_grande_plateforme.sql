-- Elengi Mall · 0007 · Grande plateforme : accueil (Mode IA, Produits, Fabricants, Mondial), sous-catégories,
-- messagerie (étiquettes, archives, assistant IA des boutiques), panier (sélection, coupons), Mon Elengi
-- (résumé, suivi des colis, historique), profil privé (entreprise, fiscal, préférences), assistance, avis sur l'application.

-- =====================================================================
-- 1. Référentiels : pays des fournisseurs, langues de traduction, sous-catégories
-- =====================================================================
insert into public.countries (code, name, currency, phone_prefix, region, enabled) values
  ('TR', '{"fr":"Turquie","en":"Türkiye","ln":"Turquie","sw":"Uturuki"}', null, '+90', 'world', false),
  ('AE', '{"fr":"Émirats arabes unis","en":"United Arab Emirates","ln":"Émirats arabes unis","sw":"Falme za Kiarabu"}', null, '+971', 'world', false),
  ('IN', '{"fr":"Inde","en":"India","ln":"Inde","sw":"India"}', null, '+91', 'world', false),
  ('ZA', '{"fr":"Afrique du Sud","en":"South Africa","ln":"Afrika ya Sudi","sw":"Afrika Kusini"}', null, '+27', 'southern', false),
  ('NG', '{"fr":"Nigeria","en":"Nigeria","ln":"Nigeria","sw":"Nigeria"}', null, '+234', 'western', false),
  ('GH', '{"fr":"Ghana","en":"Ghana","ln":"Ghana","sw":"Ghana"}', null, '+233', 'western', false),
  ('BI', '{"fr":"Burundi","en":"Burundi","ln":"Burundi","sw":"Burundi"}', null, '+257', 'eastern', false),
  ('ZM', '{"fr":"Zambie","en":"Zambia","ln":"Zambie","sw":"Zambia"}', null, '+260', 'southern', false),
  ('ET', '{"fr":"Éthiopie","en":"Ethiopia","ln":"Éthiopie","sw":"Ethiopia"}', null, '+251', 'eastern', false),
  ('EG', '{"fr":"Égypte","en":"Egypt","ln":"Égypte","sw":"Misri"}', null, '+20', 'northern', false),
  ('MA', '{"fr":"Maroc","en":"Morocco","ln":"Maroc","sw":"Moroko"}', null, '+212', 'northern', false),
  ('FR', '{"fr":"France","en":"France","ln":"France","sw":"Ufaransa"}', 'EUR', '+33', 'world', false),
  ('BE', '{"fr":"Belgique","en":"Belgium","ln":"Belezi","sw":"Ubelgiji"}', 'EUR', '+32', 'world', false),
  ('DE', '{"fr":"Allemagne","en":"Germany","ln":"Allemagne","sw":"Ujerumani"}', 'EUR', '+49', 'world', false),
  ('IT', '{"fr":"Italie","en":"Italy","ln":"Italie","sw":"Italia"}', 'EUR', '+39', 'world', false),
  ('ES', '{"fr":"Espagne","en":"Spain","ln":"Espagne","sw":"Uhispania"}', 'EUR', '+34', 'world', false),
  ('PT', '{"fr":"Portugal","en":"Portugal","ln":"Portugal","sw":"Ureno"}', 'EUR', '+351', 'world', false),
  ('GB', '{"fr":"Royaume-Uni","en":"United Kingdom","ln":"Angleterre","sw":"Uingereza"}', null, '+44', 'world', false),
  ('US', '{"fr":"États-Unis","en":"United States","ln":"Amerika","sw":"Marekani"}', 'USD', '+1', 'world', false),
  ('CA', '{"fr":"Canada","en":"Canada","ln":"Canada","sw":"Kanada"}', null, '+1', 'world', false),
  ('BR', '{"fr":"Brésil","en":"Brazil","ln":"Brésil","sw":"Brazili"}', null, '+55', 'world', false),
  ('JP', '{"fr":"Japon","en":"Japan","ln":"Japon","sw":"Japani"}', null, '+81', 'world', false),
  ('KR', '{"fr":"Corée du Sud","en":"South Korea","ln":"Corée ya Sudi","sw":"Korea Kusini"}', null, '+82', 'world', false),
  ('VN', '{"fr":"Viêt Nam","en":"Vietnam","ln":"Viêt Nam","sw":"Vietnam"}', null, '+84', 'world', false),
  ('TH', '{"fr":"Thaïlande","en":"Thailand","ln":"Thaïlande","sw":"Tailandi"}', null, '+66', 'world', false),
  ('MY', '{"fr":"Malaisie","en":"Malaysia","ln":"Malaisie","sw":"Malaysia"}', null, '+60', 'world', false),
  ('PK', '{"fr":"Pakistan","en":"Pakistan","ln":"Pakistan","sw":"Pakistani"}', null, '+92', 'world', false)
on conflict (code) do nothing;

-- Langues des messages traduits (l'interface reste en français, anglais, lingala et swahili)
insert into public.languages (code, name, enabled, sort) values
  ('zh', '中文', false, 20), ('ar', 'العربية', false, 21), ('pt', 'Português', false, 22),
  ('es', 'Español', false, 23), ('tr', 'Türkçe', false, 24), ('hi', 'हिन्दी', false, 25)
on conflict (code) do nothing;

-- Icônes des catégories : noms de la bibliothèque Material Community Icons utilisée par l'application
update public.categories c set icon = v.icon from (values
  ('construction','home-city'), ('agriculture-alimentation','sprout'), ('telephones-electronique','cellphone'),
  ('mode-textile','tshirt-crew'), ('beaute-soins','lipstick'), ('maison-cuisine','sofa'), ('energie-solaire','solar-power'),
  ('auto-pieces','car'), ('machines-industrie','cog'), ('sante-medical','medical-bag'), ('bureau-papeterie','pencil'),
  ('emballage','package-variant')) v(slug, icon)
where c.slug = v.slug and c.parent_id is null;

insert into public.categories (parent_id, slug, name, icon, sort)
select p.id, v.slug, v.name::jsonb, v.icon, v.sort
from (values
  ('construction','ciment-granulats','{"fr":"Ciment et granulats","en":"Cement & aggregates","ln":"Sima mpe mabanga","sw":"Saruji na kokoto"}','wall',1),
  ('construction','fer-acier','{"fr":"Fer et acier","en":"Iron & steel","ln":"Ebende","sw":"Chuma"}','hammer',2),
  ('construction','toiture','{"fr":"Tôles et toiture","en":"Roofing","ln":"Ba tôle","sw":"Mabati"}','home-roof',3),
  ('construction','plomberie','{"fr":"Plomberie","en":"Plumbing","ln":"Ba tiyo ya mai","sw":"Mabomba"}','pipe',4),
  ('construction','electricite-batiment','{"fr":"Électricité du bâtiment","en":"Electrical supplies","ln":"Kura ya ndako","sw":"Vifaa vya umeme"}','power-plug',5),
  ('construction','peinture','{"fr":"Peinture","en":"Paint","ln":"Langi","sw":"Rangi"}','format-paint',6),
  ('construction','portes-fenetres','{"fr":"Portes et fenêtres","en":"Doors & windows","ln":"Bikuke mpe maninisa","sw":"Milango na madirisha"}','door',7),
  ('construction','carrelage-sanitaire','{"fr":"Carrelage et sanitaire","en":"Tiles & sanitary ware","ln":"Ba carreaux","sw":"Vigae na vifaa vya bafu"}','toilet',8),
  ('construction','outillage','{"fr":"Outillage","en":"Tools","ln":"Bisaleli","sw":"Zana"}','tools',9),
  ('agriculture-alimentation','cereales-farines','{"fr":"Céréales et farines","en":"Grains & flour","ln":"Mbuma mpe fufu","sw":"Nafaka na unga"}','rice',1),
  ('agriculture-alimentation','boissons','{"fr":"Boissons","en":"Beverages","ln":"Bimeli","sw":"Vinywaji"}','bottle-soda',2),
  ('agriculture-alimentation','huiles-epices','{"fr":"Huiles et épices","en":"Oils & spices","ln":"Mafuta mpe bilei","sw":"Mafuta na viungo"}','food-variant',3),
  ('agriculture-alimentation','semences-engrais','{"fr":"Semences et engrais","en":"Seeds & fertilizers","ln":"Mbuma ya kolona","sw":"Mbegu na mbolea"}','seed',4),
  ('agriculture-alimentation','machines-agricoles','{"fr":"Machines agricoles","en":"Farm machinery","ln":"Masini ya bilanga","sw":"Mashine za kilimo"}','tractor',5),
  ('agriculture-alimentation','elevage','{"fr":"Élevage","en":"Livestock","ln":"Kobokola banyama","sw":"Mifugo"}','cow',6),
  ('agriculture-alimentation','peche','{"fr":"Pêche et produits de la mer","en":"Fishing & seafood","ln":"Mbisi","sw":"Samaki"}','fish',7),
  ('agriculture-alimentation','cafe-cacao-the','{"fr":"Café, cacao et thé","en":"Coffee, cocoa & tea","ln":"Kawa mpe kakao","sw":"Kahawa, kakao na chai"}','coffee',8),
  ('agriculture-alimentation','fruits-legumes','{"fr":"Fruits et légumes","en":"Fruits & vegetables","ln":"Mbuma mpe ndunda","sw":"Matunda na mboga"}','food-apple',9),
  ('telephones-electronique','smartphones','{"fr":"Smartphones","en":"Smartphones","ln":"Batelefone","sw":"Simu janja"}','cellphone',1),
  ('telephones-electronique','chargeurs-batteries','{"fr":"Chargeurs et batteries externes","en":"Chargers & power banks","ln":"Ba chargeur","sw":"Chaja na betri"}','battery-charging',2),
  ('telephones-electronique','ordinateurs','{"fr":"Ordinateurs et tablettes","en":"Computers & tablets","ln":"Ba ordinateur","sw":"Kompyuta na tableti"}','laptop',3),
  ('telephones-electronique','tv-audio','{"fr":"TV et audio","en":"TV & audio","ln":"Televizio mpe radio","sw":"TV na sauti"}','television',4),
  ('telephones-electronique','ecouteurs','{"fr":"Écouteurs et casques","en":"Headphones","ln":"Ba écouteur","sw":"Vipokea sauti"}','headphones',5),
  ('telephones-electronique','cameras','{"fr":"Appareils photo et caméras","en":"Cameras","ln":"Ba camera","sw":"Kamera"}','camera',6),
  ('telephones-electronique','securite-cctv','{"fr":"Sécurité et vidéosurveillance","en":"Security & CCTV","ln":"Bobateli","sw":"Usalama na CCTV"}','cctv',7),
  ('telephones-electronique','reseau-internet','{"fr":"Réseau et Internet","en":"Networking","ln":"Internet","sw":"Mtandao"}','router-wireless',8),
  ('telephones-electronique','composants','{"fr":"Composants électroniques","en":"Electronic components","ln":"Biteni ya kura","sw":"Vipuri vya elektroniki"}','chip',9),
  ('mode-textile','vetements-hommes','{"fr":"Vêtements homme","en":"Men''s clothing","ln":"Bilamba ya mibali","sw":"Nguo za wanaume"}','tshirt-crew',1),
  ('mode-textile','vetements-femmes','{"fr":"Vêtements femme","en":"Women''s clothing","ln":"Bilamba ya basi","sw":"Nguo za wanawake"}','hanger',2),
  ('mode-textile','pagnes-tissus','{"fr":"Pagnes et tissus","en":"Fabrics & wax prints","ln":"Bilamba ya liputa","sw":"Vitambaa"}','scissors-cutting',3),
  ('mode-textile','chaussures','{"fr":"Chaussures","en":"Shoes","ln":"Sapato","sw":"Viatu"}','shoe-sneaker',4),
  ('mode-textile','sacs-bagages','{"fr":"Sacs et bagages","en":"Bags & luggage","ln":"Bisaka","sw":"Mifuko na mizigo"}','bag-personal',5),
  ('mode-textile','montres-bijoux','{"fr":"Montres et bijoux","en":"Watches & jewellery","ln":"Montre mpe biloko ya kitoko","sw":"Saa na vito"}','watch',6),
  ('mode-textile','enfants-bebes','{"fr":"Enfants et bébés","en":"Kids & baby","ln":"Bana","sw":"Watoto"}','baby-bottle',7),
  ('mode-textile','tenues-travail','{"fr":"Uniformes et tenues de travail","en":"Uniforms & workwear","ln":"Bilamba ya mosala","sw":"Sare na nguo za kazi"}','hard-hat',8),
  ('beaute-soins','soins-peau','{"fr":"Soins de la peau","en":"Skin care","ln":"Bobateli ya poso","sw":"Utunzaji wa ngozi"}','spray-bottle',1),
  ('beaute-soins','cheveux-perruques','{"fr":"Cheveux et perruques","en":"Hair & wigs","ln":"Suki mpe perruque","sw":"Nywele na mawigi"}','hair-dryer',2),
  ('beaute-soins','maquillage','{"fr":"Maquillage","en":"Makeup","ln":"Kitoko ya elongi","sw":"Vipodozi"}','lipstick',3),
  ('beaute-soins','parfums','{"fr":"Parfums","en":"Fragrances","ln":"Malasi","sw":"Manukato"}','spray',4),
  ('beaute-soins','hygiene-savons','{"fr":"Hygiène et savons","en":"Hygiene & soap","ln":"Bopeto mpe sabuni","sw":"Usafi na sabuni"}','hand-wash',5),
  ('beaute-soins','onglerie','{"fr":"Onglerie","en":"Nail care","ln":"Manzaka","sw":"Kucha"}','brush',6),
  ('beaute-soins','equipement-salon','{"fr":"Équipement de salon","en":"Salon equipment","ln":"Biloko ya salon","sw":"Vifaa vya saluni"}','content-cut',7),
  ('beaute-soins','rasage-barbier','{"fr":"Rasage et barbier","en":"Shaving & barber","ln":"Kokata mandefu","sw":"Kunyoa"}','face-man',8),
  ('maison-cuisine','meubles','{"fr":"Meubles","en":"Furniture","ln":"Biloko ya ndako","sw":"Samani"}','sofa',1),
  ('maison-cuisine','literie','{"fr":"Literie","en":"Bedding","ln":"Mbeto","sw":"Matandiko"}','bed',2),
  ('maison-cuisine','ustensiles-cuisine','{"fr":"Ustensiles de cuisine","en":"Cookware","ln":"Bisaleli ya kuku","sw":"Vyombo vya jikoni"}','pot-steam',3),
  ('maison-cuisine','electromenager','{"fr":"Électroménager","en":"Home appliances","ln":"Masini ya ndako","sw":"Vifaa vya nyumbani"}','fridge',4),
  ('maison-cuisine','decoration','{"fr":"Décoration","en":"Home décor","ln":"Bobongisi ndako","sw":"Mapambo"}','lamp',5),
  ('maison-cuisine','nettoyage','{"fr":"Nettoyage","en":"Cleaning","ln":"Bopeto","sw":"Usafi"}','broom',6),
  ('maison-cuisine','vaisselle','{"fr":"Vaisselle","en":"Tableware","ln":"Ba sani","sw":"Vyombo vya mezani"}','silverware-fork-knife',7),
  ('maison-cuisine','ventilation-climatisation','{"fr":"Ventilation et climatisation","en":"Fans & air conditioning","ln":"Mopepe","sw":"Feni na viyoyozi"}','fan',8),
  ('energie-solaire','panneaux-solaires','{"fr":"Panneaux solaires","en":"Solar panels","ln":"Ba panneau solaire","sw":"Paneli za sola"}','solar-panel',1),
  ('energie-solaire','batteries','{"fr":"Batteries","en":"Batteries","ln":"Ba batterie","sw":"Betri"}','battery',2),
  ('energie-solaire','onduleurs','{"fr":"Onduleurs et convertisseurs","en":"Inverters","ln":"Ba onduleur","sw":"Inveta"}','sine-wave',3),
  ('energie-solaire','groupes-electrogenes','{"fr":"Groupes électrogènes","en":"Generators","ln":"Ba groupe","sw":"Jenereta"}','engine',4),
  ('energie-solaire','eclairage-led','{"fr":"Éclairage LED","en":"LED lighting","ln":"Miinda","sw":"Taa za LED"}','lightbulb-on-outline',5),
  ('energie-solaire','kits-solaires','{"fr":"Kits solaires","en":"Solar kits","ln":"Ba kit solaire","sw":"Vifaa kamili vya sola"}','solar-power',6),
  ('energie-solaire','cables-fils','{"fr":"Câbles et fils","en":"Cables & wires","ln":"Ba nsinga","sw":"Nyaya"}','cable-data',7),
  ('energie-solaire','pompes-eau','{"fr":"Pompes à eau","en":"Water pumps","ln":"Ba pompe ya mai","sw":"Pampu za maji"}','water-pump',8),
  ('auto-pieces','voitures','{"fr":"Voitures","en":"Cars","ln":"Mituka","sw":"Magari"}','car',1),
  ('auto-pieces','motos-tricycles','{"fr":"Motos et tricycles","en":"Motorcycles","ln":"Ba moto","sw":"Pikipiki"}','motorbike',2),
  ('auto-pieces','camions-engins','{"fr":"Camions et engins","en":"Trucks","ln":"Ba camion","sw":"Malori"}','truck',3),
  ('auto-pieces','pneus-jantes','{"fr":"Pneus et jantes","en":"Tyres & rims","ln":"Ba pneu","sw":"Matairi"}','tire',4),
  ('auto-pieces','pieces-moteur','{"fr":"Pièces moteur","en":"Engine parts","ln":"Biteni ya motele","sw":"Vipuri vya injini"}','engine-outline',5),
  ('auto-pieces','huiles-lubrifiants','{"fr":"Huiles et lubrifiants","en":"Oils & lubricants","ln":"Mafuta ya motele","sw":"Mafuta ya injini"}','oil',6),
  ('auto-pieces','accessoires-auto','{"fr":"Accessoires auto","en":"Car accessories","ln":"Biloko ya motuka","sw":"Vifaa vya gari"}','car-seat',7),
  ('auto-pieces','outillage-garage','{"fr":"Outillage de garage","en":"Garage tools","ln":"Bisaleli ya garage","sw":"Zana za gereji"}','car-wrench',8),
  ('machines-industrie','machines-alimentaires','{"fr":"Machines alimentaires","en":"Food processing machines","ln":"Masini ya bilei","sw":"Mashine za chakula"}','pot-mix',1),
  ('machines-industrie','engins-chantier','{"fr":"Engins de chantier","en":"Construction machinery","ln":"Masini ya kotonga","sw":"Mashine za ujenzi"}','excavator',2),
  ('machines-industrie','equipement-minier','{"fr":"Équipement minier","en":"Mining equipment","ln":"Biloko ya mine","sw":"Vifaa vya madini"}','pickaxe',3),
  ('machines-industrie','machines-emballage','{"fr":"Machines d''emballage","en":"Packaging machines","ln":"Masini ya bizipeli","sw":"Mashine za kufungasha"}','package-variant-closed',4),
  ('machines-industrie','impression-marquage','{"fr":"Impression et marquage","en":"Printing & marking","ln":"Bimprimante","sw":"Uchapishaji"}','printer-3d',5),
  ('machines-industrie','compresseurs-pompes','{"fr":"Compresseurs et pompes","en":"Compressors & pumps","ln":"Ba compresseur","sw":"Kompresa na pampu"}','gauge',6),
  ('machines-industrie','soudure','{"fr":"Soudure","en":"Welding","ln":"Kosodé","sw":"Uchomeleaji"}','fire',7),
  ('machines-industrie','pieces-industrielles','{"fr":"Pièces industrielles","en":"Industrial parts","ln":"Biteni ya bizaleli","sw":"Vipuri vya viwandani"}','cogs',8),
  ('sante-medical','pharmacie','{"fr":"Pharmacie et parapharmacie","en":"Pharmacy supplies","ln":"Kisi","sw":"Dawa"}','pill',1),
  ('sante-medical','materiel-medical','{"fr":"Matériel médical","en":"Medical equipment","ln":"Biloko ya minganga","sw":"Vifaa tiba"}','stethoscope',2),
  ('sante-medical','consommables-medicaux','{"fr":"Consommables médicaux","en":"Medical consumables","ln":"Biloko ya mbala moko","sw":"Vifaa vya matumizi"}','needle',3),
  ('sante-medical','laboratoire','{"fr":"Laboratoire","en":"Laboratory","ln":"Laboratoire","sw":"Maabara"}','microscope',4),
  ('sante-medical','protection-hygiene','{"fr":"Protection et hygiène","en":"Protective equipment","ln":"Bobateli","sw":"Vifaa vya kujikinga"}','face-mask',5),
  ('sante-medical','aide-mobilite','{"fr":"Aide à la mobilité","en":"Mobility aids","ln":"Bisalisi ya kotambola","sw":"Vifaa vya kutembea"}','wheelchair-accessibility',6),
  ('sante-medical','dentaire','{"fr":"Dentaire","en":"Dental","ln":"Mino","sw":"Meno"}','tooth-outline',7),
  ('sante-medical','tests-diagnostic','{"fr":"Tests et diagnostic","en":"Tests & diagnostics","ln":"Bomekisi","sw":"Vipimo"}','thermometer',8),
  ('bureau-papeterie','fournitures-scolaires','{"fr":"Fournitures scolaires","en":"School supplies","ln":"Biloko ya kelasi","sw":"Vifaa vya shule"}','school',1),
  ('bureau-papeterie','papeterie','{"fr":"Papeterie","en":"Stationery","ln":"Mikanda","sw":"Vifaa vya maandishi"}','pencil',2),
  ('bureau-papeterie','papier-cahiers','{"fr":"Papier et cahiers","en":"Paper & notebooks","ln":"Papie","sw":"Karatasi na madaftari"}','notebook',3),
  ('bureau-papeterie','imprimantes-encres','{"fr":"Imprimantes et encres","en":"Printers & ink","ln":"Ba imprimante","sw":"Printa na wino"}','printer',4),
  ('bureau-papeterie','mobilier-bureau','{"fr":"Mobilier de bureau","en":"Office furniture","ln":"Biloko ya biro","sw":"Samani za ofisi"}','chair-rolling',5),
  ('bureau-papeterie','classement-archivage','{"fr":"Classement et archivage","en":"Filing & storage","ln":"Kobomba mikanda","sw":"Kuhifadhi nyaraka"}','folder',6),
  ('bureau-papeterie','calculatrices','{"fr":"Calculatrices et petit matériel","en":"Calculators","ln":"Ba calculatrice","sw":"Vikokotoo"}','calculator',7),
  ('bureau-papeterie','arts-creatifs','{"fr":"Arts créatifs","en":"Arts & crafts","ln":"Bililingi","sw":"Sanaa"}','palette',8),
  ('emballage','cartons','{"fr":"Cartons","en":"Cardboard boxes","ln":"Ba katɔ","sw":"Makasha"}','package-variant',1),
  ('emballage','sacs-sachets','{"fr":"Sacs et sachets","en":"Bags & sachets","ln":"Ba saki","sw":"Mifuko"}','shopping',2),
  ('emballage','bouteilles-flacons','{"fr":"Bouteilles et flacons","en":"Bottles & jars","ln":"Ba molangi","sw":"Chupa"}','bottle-wine',3),
  ('emballage','emballage-alimentaire','{"fr":"Emballage alimentaire","en":"Food packaging","ln":"Bizipeli ya bilei","sw":"Vifungashio vya chakula"}','food-takeout-box',4),
  ('emballage','gobelets-jetables','{"fr":"Gobelets et vaisselle jetable","en":"Disposable cups","ln":"Ba kopo","sw":"Vikombe vya kutupwa"}','cup',5),
  ('emballage','etiquettes-adhesifs','{"fr":"Étiquettes et adhésifs","en":"Labels & tape","ln":"Ba étiquette","sw":"Lebo na tepu"}','label',6),
  ('emballage','sacs-industriels','{"fr":"Sacs industriels","en":"Industrial sacks","ln":"Ba saki ya minene","sw":"Magunia"}','sack',7),
  ('emballage','films-protection','{"fr":"Films et protections","en":"Wrap & protection","ln":"Ba film","sw":"Filamu za kufungia"}','layers',8)
) v(parent, slug, name, icon, sort)
join public.categories p on p.slug = v.parent and p.parent_id is null
on conflict (slug) do nothing;

-- =====================================================================
-- 2. Boutiques : langue des échanges, fuseau horaire, assistant IA, acheteurs fidèles
-- =====================================================================
alter table public.stores
  add column lang text not null default 'fr' references public.languages(code),
  add column timezone text check (timezone is null or timezone ~ '^[A-Za-z]+(/[A-Za-z0-9_+-]+){1,2}$'),
  add column ai_assistant boolean not null default true,
  add column buyers_count int not null default 0,
  add column repeat_buyers int not null default 0;

create or replace function private.guard_store_extra() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or new.contact_avatar_path is distinct from old.contact_avatar_path)
     and new.contact_avatar_path is not null and split_part(new.contact_avatar_path, '/', 1) <> new.id::text then
    raise exception 'Fichier non valide pour cette boutique' using errcode = '22023';
  end if;
  if auth.uid() is null or private.is_system() or private.has_permission('sellers.verify') then return new; end if;
  if tg_op = 'INSERT' then
    new.trademark_verified := false; new.buyers_count := 0; new.repeat_buyers := 0;
  else
    new.trademark_verified := old.trademark_verified; new.buyers_count := old.buyers_count; new.repeat_buyers := old.repeat_buyers;
  end if;
  return new;
end $$;

create or replace function private.store_public(st public.stores) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', st.id, 'name', st.name, 'slug', st.slug, 'seller_type', st.seller_type, 'description', st.description,
    'logo_path', st.logo_path, 'banner_path', st.banner_path, 'country_code', st.country_code, 'province', st.province,
    'city', st.city, 'status', st.status, 'verified', st.status = 'verified', 'verified_at', st.verified_at,
    'rating', st.rating, 'rating_count', st.rating_count, 'followers_count', st.followers_count, 'joined_at', st.created_at,
    'year_established', st.year_established, 'employees_range', st.employees_range, 'factory_area_m2', st.factory_area_m2,
    'main_markets', to_jsonb(st.main_markets), 'services', to_jsonb(st.services), 'customization', to_jsonb(st.customization),
    'contact_name', st.contact_name, 'contact_title', st.contact_title, 'contact_avatar_path', st.contact_avatar_path,
    'trademark_verified', st.trademark_verified, 'calls_enabled', st.calls_enabled,
    'lang', st.lang, 'timezone', st.timezone, 'ai_assistant', st.ai_assistant,
    'buyers_count', st.buyers_count,
    'repeat_rate', case when st.buyers_count >= 5 then round(st.repeat_buyers::numeric / st.buyers_count, 4) end);
$$;

-- Ventes et acheteurs fidèles tenus par la base quand une commande entre ou sort des statuts comptés
create or replace function private.track_sales() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_was boolean; v_is boolean; v_prev text;
begin
  v_was := old.status in ('paid','preparing','shipped','delivered','completed','disputed');
  v_is := new.status in ('paid','preparing','shipped','delivered','completed','disputed');
  if v_was = v_is then return null; end if;
  v_prev := private.enter_system();
  update public.products p set sold_count = greatest(0, p.sold_count + case when v_is then x.q else -x.q end)
    from (select i.product_id, sum(i.quantity)::int as q from public.order_items i
           where i.order_id = new.id and i.product_id is not null group by i.product_id) x
   where p.id = x.product_id;
  update public.stores s set buyers_count = x.buyers, repeat_buyers = x.repeaters
    from (select count(*)::int as buyers, (count(*) filter (where b.n > 1))::int as repeaters
            from (select o.buyer_id, count(*) as n from public.orders o
                   where o.store_id = new.store_id and o.status in ('paid','preparing','shipped','delivered','completed','disputed')
                   group by o.buyer_id) b) x
   where s.id = new.store_id;
  perform private.leave_system(v_prev);
  return null;
end $$;

-- =====================================================================
-- 3. Messages : réponses de l'assistant IA de la boutique (écrites seulement par le service)
-- =====================================================================
alter table public.messages add column ai_generated boolean not null default false;

create or replace function private.screen_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_conv public.conversations%rowtype;
  v_owner uuid;
  v_body text := coalesce(new.body, '');
  v_masked text;
  v_reasons text[] := '{}';
begin
  select * into v_conv from public.conversations where id = new.conversation_id;
  if not found then raise exception 'Conversation introuvable' using errcode = '22023'; end if;
  select owner_id into v_owner from public.stores where id = v_conv.store_id;
  -- Seul le service de l'assistant peut écrire un message marqué « IA » (jamais un client de l'API)
  if coalesce(auth.role(), '') <> 'service_role' then new.ai_generated := false; end if;
  if new.sender_id is not null and exists (
      select 1 from public.user_blocks b
       where b.blocked_id = new.sender_id
         and b.blocker_id = case when new.sender_id = v_conv.buyer_id then v_owner else v_conv.buyer_id end) then
    raise exception 'Ce contact ne reçoit plus vos messages' using errcode = '42501';
  end if;
  new.risk_flag := false; new.risk_reasons := '{}'; new.moderation_status := 'ok'; new.translations := '{}';
  if new.lang is null and new.sender_id is not null then
    select lang into new.lang from public.profiles where id = new.sender_id;
  end if;
  if new.kind <> 'system' and length(v_body) > 0 then
    v_masked := v_body;
    if v_body ~ '(\+|00)\s?\d([-\s.]?\d){7,13}' or v_body ~ '(^|[^0-9])0[-\s.]?[89]\d([-\s.]?\d){7}($|[^0-9])' then
      v_reasons := v_reasons || 'phone'::text;
      v_masked := regexp_replace(v_masked, '(\+|00)\s?\d([-\s.]?\d){7,13}', '[numéro masqué]', 'g');
      v_masked := regexp_replace(v_masked, '0[-\s.]?[89]\d([-\s.]?\d){7}', '[numéro masqué]', 'g');
    end if;
    if v_body ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
      v_reasons := v_reasons || 'email'::text;
      v_masked := regexp_replace(v_masked, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[e-mail masqué]', 'g');
    end if;
    if v_body ~* '(whats\s?app|wa\.me|telegram|t\.me/|wechat|\msignal\M)' then
      v_reasons := v_reasons || 'external_app'::text;
    end if;
    if v_body ~* '(western\s?union|money\s?gram|hors\s+(de\s+)?(l.)?app|en\s+dehors\s+de|paie(ment|z|r)?\s+(en\s+)?direct|pay\s+direct|outside\s+(the\s+)?app|off.platform|\m(mon|ma)\s+(m-?pesa|airtel|orange\s?money|compte|num[eé]ro)|\mmy\s+(m-?pesa|number|account)|tinda\s+mbongo|tuma\s+pesa|nitumie\s+pesa|lipa\s+moja\s+kwa\s+moja)' then
      v_reasons := v_reasons || 'off_platform_payment'::text;
    end if;
    if cardinality(v_reasons) > 0 then
      new.risk_flag := true; new.risk_reasons := v_reasons;
      if v_masked <> v_body then
        insert into public.audit_log (actor_id, action, entity, entity_id, data)
        values (new.sender_id, 'message.masked', 'messages', new.id::text,
                jsonb_build_object('conversation_id', new.conversation_id, 'original', v_body, 'reasons', v_reasons));
        new.body := v_masked;
      end if;
    end if;
  end if;
  return new;
end $$;

-- =====================================================================
-- 4. Conversations : étiquettes personnelles (« Mes étiquettes »)
-- =====================================================================
create table public.conversation_tags (
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 30),
  created_at timestamptz not null default now(),
  primary key (user_id, conversation_id, label));
create index conversation_tags_conv_idx on public.conversation_tags (conversation_id);
alter table public.conversation_tags enable row level security;
create policy conversation_tags_own on public.conversation_tags for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.is_conversation_party(conversation_id));
revoke all on public.conversation_tags from anon;

-- =====================================================================
-- 5. Données privées du compte : entreprise, informations fiscales, préférences
-- =====================================================================
alter table public.user_private
  add column company_role text check (company_role in ('buyer','reseller','manufacturer','retailer','individual','other')),
  add column company_address text check (char_length(company_address) <= 300),
  add column tax_info jsonb not null default '{}'::jsonb check (jsonb_typeof(tax_info) = 'object'),
  add column sourcing_frequency text check (sourcing_frequency in ('weekly','monthly','quarterly','yearly','occasional')),
  add column sourcing_budget text check (sourcing_budget in ('lt_1k','1k_10k','10k_100k','100k_1m','gt_1m')),
  add column notification_prefs jsonb not null default '{}'::jsonb check (jsonb_typeof(notification_prefs) = 'object'),
  add column data_saver boolean not null default false;
grant update (company_role, company_address, tax_info, sourcing_frequency, sourcing_budget, notification_prefs, data_saver)
  on public.user_private to authenticated;

-- Notifications : l'utilisateur peut couper un groupe (suivi de commande, devis, avis) ; le reste est toujours envoyé
create or replace function private.notify_group(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_kind like 'order%' or p_kind like 'shipment%' or p_kind like 'dispute%' or p_kind like 'refund%' then 'orders'
    when p_kind like 'quote%' or p_kind like 'rfq%' then 'quotes'
    when p_kind like 'review%' then 'reviews'
    when p_kind like 'support%' then 'support'
    else 'other' end;
$$;

create or replace function private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, data)
  select p_user, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb)
   where p_user is not null
     and (p_kind in ('payment_confirmed','order_paid')
          or coalesce((select case when jsonb_typeof(up.notification_prefs -> private.notify_group(p_kind)) = 'boolean'
                                   then (up.notification_prefs ->> private.notify_group(p_kind))::boolean end
                         from public.user_private up where up.user_id = p_user), true));
$$;

-- =====================================================================
-- 6. Coupons : réclamés par les acheteurs, appliqués à la commande (financés par la boutique)
-- =====================================================================
alter table public.coupons
  add column title text check (char_length(title) <= 80),
  add column per_user_limit int not null default 1 check (per_user_limit between 1 and 100),
  add column is_public boolean not null default true,
  add constraint coupons_percent_max check (discount_type <> 'percent' or value <= 90);

create table public.coupon_claims (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  claimed_at timestamptz not null default now(), used_at timestamptz);
create index coupon_claims_user_idx on public.coupon_claims (user_id, claimed_at desc);
create index coupon_claims_coupon_idx on public.coupon_claims (coupon_id);
create index coupon_claims_order_idx on public.coupon_claims (order_id);
alter table public.coupon_claims enable row level security;
create policy coupon_claims_read on public.coupon_claims for select to authenticated using (
  user_id = (select auth.uid())
  or exists (select 1 from public.coupons c where c.id = coupon_id and c.store_id is not null and private.is_store_member(c.store_id))
  or (select private.has_permission('marketing.manage')));
revoke insert, update, delete on public.coupon_claims from anon, authenticated;

alter table public.orders add column coupon_id uuid references public.coupons(id) on delete set null;
create index orders_coupon_idx on public.orders (coupon_id);

-- Le compteur d'utilisation n'est tenu que par la base
create or replace function private.guard_coupon() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.code := upper(btrim(new.code));
  if auth.uid() is null or private.is_system() then return new; end if;
  if tg_op = 'INSERT' then new.used_count := 0; new.created_by := auth.uid();
  else new.used_count := old.used_count; new.created_by := old.created_by; new.store_id := old.store_id; end if;
  if new.store_id is null and not private.has_permission('marketing.manage') then
    raise exception 'Coupon de boutique requis' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger coupons_guard before insert or update on public.coupons for each row execute function private.guard_coupon();

-- Commande annulée avant paiement : le coupon redevient utilisable
create or replace function private.release_coupon() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_prev text;
begin
  if new.status = 'cancelled' and old.status = 'pending_payment' and new.coupon_id is not null then
    v_prev := private.enter_system();
    update public.coupon_claims set order_id = null, used_at = null where order_id = new.id;
    update public.coupons set used_count = greatest(0, used_count - 1) where id = new.coupon_id;
    perform private.leave_system(v_prev);
  end if;
  return null;
end $$;
create trigger orders_release_coupon after update of status on public.orders
  for each row when (old.status is distinct from new.status) execute function private.release_coupon();

-- =====================================================================
-- 7. Historique de consultation : dernier passage du jour
-- =====================================================================
alter table public.product_views add column seen_at timestamptz not null default now();
create index product_views_viewer_idx on public.product_views (viewer, seen_at desc);

create or replace function public.track_product_view(p_product uuid, p_device text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_viewer text; v_store uuid; v_prev text; v_new boolean;
begin
  v_viewer := coalesce(auth.uid()::text,
                       'd:' || nullif(left(regexp_replace(coalesce(p_device, ''), '[^A-Za-z0-9_-]', '', 'g'), 64), ''));
  if v_viewer is null then return; end if;
  select p.store_id into v_store from public.products p join public.stores s on s.id = p.store_id
   where p.id = p_product and p.status = 'published' and s.status = 'verified';
  if not found then return; end if;
  if auth.uid() is not null and private.is_store_member(v_store) then return; end if;
  insert into public.product_views as v (product_id, viewer, day) values (p_product, v_viewer, current_date)
  on conflict (product_id, viewer, day) do update set seen_at = now()
  returning (xmax = 0) into v_new;
  if v_new then
    v_prev := private.enter_system();
    update public.products set view_count = view_count + 1 where id = p_product;
    perform private.leave_system(v_prev);
  end if;
end $$;

-- =====================================================================
-- 8. Demande de devis envoyée à plusieurs fournisseurs vérifiés d'une catégorie
-- =====================================================================
alter table public.rfqs
  add column title text check (char_length(title) <= 160),
  add column unit text,
  add column batch_id uuid;
create index rfqs_batch_idx on public.rfqs (batch_id) where batch_id is not null;

-- =====================================================================
-- 9. Assistance : échanges avec l'équipe Elengi Mall
-- =====================================================================
create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now());
create index support_messages_ticket_idx on public.support_messages (ticket_id, created_at);
alter table public.support_messages enable row level security;
create policy support_messages_read on public.support_messages for select to authenticated using (
  exists (select 1 from public.support_tickets t where t.id = ticket_id
            and (t.user_id = (select auth.uid()) or (select private.has_permission('support.manage')))));
create policy support_messages_insert on public.support_messages for insert to authenticated with check (
  sender_id = (select auth.uid())
  and exists (select 1 from public.support_tickets t where t.id = ticket_id and t.status <> 'closed'
                and (t.user_id = (select auth.uid()) or (select private.has_permission('support.manage')))));
revoke update, delete on public.support_messages from anon, authenticated;

create or replace function private.after_support_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.support_tickets%rowtype;
begin
  select * into t from public.support_tickets where id = new.ticket_id;
  if new.sender_id is distinct from t.user_id then
    update public.support_tickets set status = 'pending', updated_at = now() where id = t.id;
    perform private.notify(t.user_id, 'support_reply', 'Réponse de l''assistance Elengi Mall', left(new.body, 140),
                           jsonb_build_object('ticket_id', t.id));
  else
    update public.support_tickets set status = 'open', updated_at = now() where id = t.id;
  end if;
  return null;
end $$;
create trigger support_messages_after_insert after insert on public.support_messages
  for each row execute function private.after_support_message();

alter publication supabase_realtime add table public.support_messages;

-- =====================================================================
-- 10. Avis sur l'application (lus par l'équipe dans la console)
-- =====================================================================
create table public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null default auth.uid(),
  rating int not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 2000),
  app_version text check (char_length(app_version) <= 40), platform text check (platform in ('android','ios','web')),
  created_at timestamptz not null default now());
create index app_feedback_created_idx on public.app_feedback (created_at desc);
alter table public.app_feedback enable row level security;
create policy app_feedback_insert on public.app_feedback for insert to authenticated with check (user_id = (select auth.uid()));
create policy app_feedback_read on public.app_feedback for select to authenticated using (
  user_id = (select auth.uid()) or (select private.has_permission('support.manage')) or (select private.has_permission('settings.manage')));
revoke update, delete on public.app_feedback from anon, authenticated;

-- =====================================================================
-- 11. Réglages : coordonnées du virement bancaire (affichées seulement une fois renseignées dans la console)
-- =====================================================================
insert into public.platform_settings (key, value) values ('bank_transfer_details', 'null') on conflict (key) do nothing;

-- =====================================================================
-- 12. Suivi des colis : l'étape saisie met à jour l'envoi et prévient l'acheteur ;
--     l'expédition et la livraison d'une commande ajoutent leur étape automatiquement
-- =====================================================================
create or replace function private.after_shipment_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_order public.orders%rowtype;
begin
  update public.shipments set status = new.status where id = new.shipment_id;
  if new.created_by is not null then
    select o.* into v_order from public.shipments s join public.orders o on o.id = s.order_id where s.id = new.shipment_id;
    perform private.notify(v_order.buyer_id, 'shipment_update', 'Commande ' || v_order.number,
                           left(coalesce(nullif(concat_ws(' · ', new.location, new.note), ''), new.status::text), 140),
                           jsonb_build_object('order_id', v_order.id, 'status', new.status));
  end if;
  return null;
end $$;
create trigger shipment_events_after_insert after insert on public.shipment_events
  for each row execute function private.after_shipment_event();

create or replace function private.order_shipping_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ship uuid;
begin
  if new.status not in ('shipped','delivered') then return null; end if;
  insert into public.shipments (order_id, status, delivery_address)
  values (new.id, case when new.status = 'shipped' then 'in_transit' else 'delivered' end::public.shipment_status, new.shipping_address)
  on conflict (order_id) do nothing;
  select id into v_ship from public.shipments where order_id = new.id;
  insert into public.shipment_events (shipment_id, status, note)
  values (v_ship, case when new.status = 'shipped' then 'in_transit' else 'delivered' end::public.shipment_status,
          case when new.status = 'shipped' then 'Expédiée par le vendeur' else 'Livraison confirmée' end);
  return null;
end $$;
create trigger orders_shipping_events after update of status on public.orders
  for each row when (old.status is distinct from new.status) execute function private.order_shipping_events();

-- =====================================================================
-- 13. Lecture : catégories, flux, fabricants, raccourcis, compte, messagerie
-- =====================================================================
-- Carte produit compacte (raccourcis, résumés)
create or replace function private.product_card(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'title', p.title, 'price_min', p.price_min, 'price_max', p.price_max,
           'currency', p.currency, 'unit', p.unit, 'moq', p.moq, 'category_id', p.category_id,
           'image', (select m.path from public.product_media m where m.product_id = p.id and m.kind = 'image' order by m.sort, m.created_at limit 1))
    from public.products p join public.stores s on s.id = p.store_id
   where p.id = p_id and p.status = 'published' and s.status = 'verified';
$$;

-- Tuile de catégorie : photo du produit le plus vendu de la catégorie (et de ses sous-catégories), nombre de produits
create or replace function private.category_tile(p_cat uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with tree as (select c.id from public.categories c where c.id = p_cat or c.parent_id = p_cat),
  prods as (
    select p.id, p.sold_count, p.view_count, p.created_at from public.products p join public.stores s on s.id = p.store_id
     where p.status = 'published' and s.status = 'verified' and p.category_id in (select id from tree))
  select jsonb_build_object('id', c.id, 'parent_id', c.parent_id, 'slug', c.slug, 'name', c.name, 'icon', c.icon,
           'product_count', (select count(*) from prods),
           'image_path', (select m.path from prods p join public.product_media m on m.product_id = p.id and m.kind = 'image'
                           order by p.sold_count desc, p.view_count desc, p.created_at desc, m.sort limit 1))
    from public.categories c where c.id = p_cat;
$$;

create or replace function public.category_tiles(p_parent uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.category_tile(c.id) order by c.sort, c.slug), '[]'::jsonb)
    from public.categories c
   where c.is_active and (case when p_parent is null then c.parent_id is null else c.parent_id = p_parent end);
$$;

-- « Pour vous » : sous-catégories liées à ce que l'acheteur a regardé, mis en favori ou commandé, puis les plus fournies
create or replace function public.recommended_categories(p_limit int default 12) returns jsonb
language sql stable security definer set search_path = '' as $$
  with aff as (
    select p.category_id, sum(x.w) as w from (
      select v.product_id, 1 as w from public.product_views v
       where auth.uid() is not null and v.viewer = auth.uid()::text and v.seen_at > now() - interval '90 days'
      union all select f.product_id, 3 from public.favorites f where f.user_id = auth.uid()
      union all select i.product_id, 5 from public.order_items i join public.orders o on o.id = i.order_id
       where o.buyer_id = auth.uid() and i.product_id is not null) x
    join public.products p on p.id = x.product_id where p.category_id is not null group by p.category_id),
  cand as (
    select c.id, c.sort, c.slug,
           coalesce((select a.w from aff a where a.category_id = c.id), 0) as w,
           (select count(*) from public.products p join public.stores s on s.id = p.store_id
             where p.category_id = c.id and p.status = 'published' and s.status = 'verified') as n
      from public.categories c where c.is_active and c.parent_id is not null)
  select coalesce(jsonb_agg(private.category_tile(x.id) order by x.w desc, x.n desc, x.sort, x.slug), '[]'::jsonb)
    from (select * from cand order by w desc, n desc, sort, slug limit least(greatest(coalesce(p_limit, 12), 1), 60)) x;
$$;

-- Flux de produits de l'accueil, de la recherche et des catégories
--   p_tab : products (tous), local (fournisseurs du pays de livraison), global (fournisseurs d'autres pays)
--   p_filter : all, deals (boutiques avec coupon actif), custom (personnalisation), new, certified, manufacturer
--   p_sort : popular, for_you, relevance, price_asc, price_desc, new, views
create or replace function public.feed_products(
  p_tab text default 'products', p_filter text default 'all', p_country text default null,
  p_query text default null, p_category uuid default null, p_store uuid default null,
  p_sort text default 'popular', p_max_moq int default null, p_exclude uuid[] default null,
  p_limit int default 20, p_offset int default 0)
returns setof public.products language sql stable security definer set search_path = '' as $$
  with aff as (
    select p.category_id, sum(x.w) as w from (
      select v.product_id, 1 as w from public.product_views v
       where p_sort = 'for_you' and auth.uid() is not null and v.viewer = auth.uid()::text and v.seen_at > now() - interval '60 days'
      union all select f.product_id, 3 from public.favorites f where p_sort = 'for_you' and f.user_id = auth.uid()
      union all select i.product_id, 5 from public.order_items i join public.orders o on o.id = i.order_id
       where p_sort = 'for_you' and o.buyer_id = auth.uid() and i.product_id is not null) x
    join public.products p on p.id = x.product_id where p.category_id is not null group by p.category_id),
  deals as (
    select distinct c.store_id from public.coupons c
     where c.store_id is not null and c.is_active and c.is_public and c.starts_at <= now()
       and (c.ends_at is null or c.ends_at > now()) and (c.usage_limit is null or c.used_count < c.usage_limit))
  select p.* from public.products p join public.stores s on s.id = p.store_id
  where p.status = 'published' and s.status = 'verified'
    and (p_store is null or p.store_id = p_store)
    and (p_exclude is null or not (p.id = any (p_exclude)))
    and (p_category is null or p.category_id = p_category
         or p.category_id in (select c.id from public.categories c where c.parent_id = p_category))
    and (p_max_moq is null or p.moq <= p_max_moq)
    and (coalesce(p_tab, 'products') not in ('local', 'global') or p_country is null
         or (p_tab = 'local' and s.country_code = p_country) or (p_tab = 'global' and s.country_code <> p_country))
    and (case coalesce(p_filter, 'all')
           when 'deals' then p.store_id in (select d.store_id from deals d)
           when 'custom' then cardinality(coalesce(s.customization, '{}'::text[])) > 0
                               or coalesce(s.services, '{}'::text[]) && array['oem','odm','obm','private_label','design']::text[]
           when 'new' then p.created_at > now() - interval '45 days'
           when 'certified' then exists (select 1 from public.certifications ce where ce.status = 'verified'
                                          and (ce.product_id = p.id or (ce.product_id is null and ce.store_id = p.store_id)))
           when 'manufacturer' then s.seller_type = 'manufacturer'
           else true end)
    and (coalesce(trim(p_query), '') = ''
         or p.search @@ websearch_to_tsquery('simple', p_query)
         or p.title operator(extensions.%) p_query
         or p.title ilike '%' || p_query || '%')
  order by
    case when p_sort = 'relevance' and coalesce(trim(p_query), '') <> ''
         then ts_rank(p.search, websearch_to_tsquery('simple', p_query)) + extensions.similarity(p.title, p_query) end desc nulls last,
    case when p_sort = 'price_asc' then p.price_min end asc nulls last,
    case when p_sort = 'price_desc' then p.price_max end desc nulls last,
    case when p_sort = 'new' or p_filter = 'new' then p.created_at end desc nulls last,
    case when p_sort = 'views' then p.view_count end desc nulls last,
    case when p_sort = 'for_you' then coalesce((select a.w from aff a where a.category_id = p.category_id), 0) end desc nulls last,
    p.sold_count desc, p.rating_count desc, p.view_count desc, p.created_at desc, p.id
  limit least(greatest(coalesce(p_limit, 20), 1), 60) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Onglet « Fabricants » : boutiques vérifiées avec leurs trois produits phares
create or replace function public.feed_stores(
  p_type text default null, p_tab text default 'all', p_country text default null, p_query text default null,
  p_category uuid default null, p_limit int default 20, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  with base as (
    select s.* from public.stores s
     where s.status = 'verified'
       and (p_type is null or s.seller_type = p_type)
       and (coalesce(p_tab, 'all') not in ('local', 'global') or p_country is null
            or (p_tab = 'local' and s.country_code = p_country) or (p_tab = 'global' and s.country_code <> p_country))
       and exists (select 1 from public.products p where p.store_id = s.id and p.status = 'published'
                     and (p_category is null or p.category_id = p_category
                          or p.category_id in (select c.id from public.categories c where c.parent_id = p_category))
                     and (coalesce(trim(p_query), '') = '' or p.search @@ websearch_to_tsquery('simple', p_query)
                          or p.title ilike '%' || p_query || '%' or s.name ilike '%' || p_query || '%'))
     order by (s.seller_type = 'manufacturer') desc, s.rating_count desc, s.followers_count desc, s.buyers_count desc, s.created_at, s.id
     limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0))
  select coalesce(jsonb_agg(private.store_public(b) || jsonb_build_object(
      'product_count', (select count(*) from public.products p where p.store_id = b.id and p.status = 'published'),
      'products', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'price_min', t.price_min, 'price_max', t.price_max,
                         'currency', t.currency, 'moq', t.moq, 'unit', t.unit,
                         'image', (select m.path from public.product_media m where m.product_id = t.id and m.kind = 'image' order by m.sort limit 1))
                         order by t.sold_count desc, t.created_at desc), '[]'::jsonb)
                     from (select * from public.products p where p.store_id = b.id and p.status = 'published'
                            order by p.sold_count desc, p.created_at desc limit 3) t))
    order by (b.seller_type = 'manufacturer') desc, b.rating_count desc, b.followers_count desc, b.buyers_count desc, b.created_at, b.id), '[]'::jsonb)
  from base b;
$$;

-- Recherches les plus fréquentes (au moins trois personnes différentes, jamais l'auteur)
create or replace function public.trending_searches(p_limit int default 8) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(q order by n desc, q), '[]'::jsonb) from (
    select lower(btrim(h.query)) as q, count(distinct h.user_id) as n from public.search_history h
     where h.created_at > now() - interval '30 days' and h.kind = 'text' and char_length(btrim(h.query)) between 2 and 40
     group by lower(btrim(h.query)) having count(distinct h.user_id) >= 3
     order by n desc, q limit least(greatest(coalesce(p_limit, 8), 1), 20)) x;
$$;

-- Accueil : dernier produit regardé, dernier produit commandé, une catégorie à explorer
create or replace function public.home_shortcuts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_hist jsonb; v_reorder jsonb; v_cat uuid; v_top uuid;
begin
  if v_uid is null then return '{}'::jsonb; end if;
  select private.product_card(v.product_id) into v_hist from public.product_views v
    join public.products p on p.id = v.product_id join public.stores s on s.id = p.store_id
   where v.viewer = v_uid::text and p.status = 'published' and s.status = 'verified'
   order by v.seen_at desc limit 1;
  select private.product_card(i.product_id) into v_reorder from public.order_items i
    join public.orders o on o.id = i.order_id join public.products p on p.id = i.product_id join public.stores s on s.id = p.store_id
   where o.buyer_id = v_uid and o.paid_at is not null and p.status = 'published' and s.status = 'verified'
   order by o.paid_at desc limit 1;
  select p.category_id into v_cat from public.product_views v join public.products p on p.id = v.product_id
   where v.viewer = v_uid::text and p.category_id is not null and v.seen_at > now() - interval '60 days'
   group by p.category_id order by count(*) desc, max(v.seen_at) desc limit 1;
  if v_cat is not null then
    select p.id into v_top from public.products p join public.stores s on s.id = p.store_id
     where p.category_id = v_cat and p.status = 'published' and s.status = 'verified'
       and p.id is distinct from (v_hist ->> 'id')::uuid
     order by p.sold_count desc, p.view_count desc, p.created_at desc limit 1;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'history', v_hist, 'reorder', v_reorder,
    'explore', case when v_top is not null then jsonb_build_object(
                 'category', (select jsonb_build_object('id', c.id, 'name', c.name) from public.categories c where c.id = v_cat),
                 'product', private.product_card(v_top)) end));
end $$;

-- Historique de consultation de l'acheteur (produits encore en vente), du plus récent au plus ancien
create or replace function public.my_history(p_limit int default 30, p_offset int default 0)
returns setof public.products language sql stable security definer set search_path = '' as $$
  select p.* from public.products p
    join public.stores s on s.id = p.store_id
    join (select v.product_id, max(v.seen_at) as at from public.product_views v
           where auth.uid() is not null and v.viewer = auth.uid()::text group by v.product_id) h on h.product_id = p.id
   where p.status = 'published' and s.status = 'verified'
   order by h.at desc, p.id
   limit least(greatest(coalesce(p_limit, 30), 1), 60) offset greatest(coalesce(p_offset, 0), 0);
$$;

create or replace function public.clear_history() returns void
language sql security definer set search_path = '' as $$
  delete from public.product_views where auth.uid() is not null and viewer = auth.uid()::text;
$$;

-- « Inspiré de vos visites » : produits des mêmes catégories que les favoris, les commandes, l'historique ou une catégorie
create or replace function public.inspired_products(p_source text default 'history', p_limit int default 20, p_offset int default 0)
returns setof public.products language sql stable security definer set search_path = '' as $$
  with src as (
    select f.product_id from public.favorites f where p_source = 'favorites' and f.user_id = auth.uid()
    union select i.product_id from public.order_items i join public.orders o on o.id = i.order_id
     where p_source = 'orders' and o.buyer_id = auth.uid() and i.product_id is not null
    union select v.product_id from public.product_views v
     where p_source = 'history' and auth.uid() is not null and v.viewer = auth.uid()::text),
  cats as (
    select distinct p.category_id from public.products p where p.id in (select product_id from src) and p.category_id is not null
    union select private.try_uuid(p_source) where private.try_uuid(p_source) is not null)
  select p.* from public.products p join public.stores s on s.id = p.store_id
   where p.status = 'published' and s.status = 'verified'
     and p.id not in (select product_id from src)
     and (p.category_id in (select category_id from cats)
          or p.category_id in (select c.id from public.categories c where c.parent_id in (select category_id from cats)))
   order by p.sold_count desc, p.rating_count desc, p.view_count desc, p.created_at desc, p.id
   limit least(greatest(coalesce(p_limit, 20), 1), 60) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- « Mon Elengi » : commandes par étape, favoris, historique, coupons, dernier suivi de colis
create or replace function public.account_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v jsonb;
begin
  if v_uid is null then return '{}'::jsonb; end if;
  select jsonb_build_object(
    'orders', (select jsonb_build_object(
        'pending_payment', count(*) filter (where o.status = 'pending_payment'),
        'to_ship', count(*) filter (where o.status in ('paid','preparing')),
        'to_receive', count(*) filter (where o.status = 'shipped'),
        'refunds', count(*) filter (where o.status in ('refunded','disputed')
                                     or exists (select 1 from public.disputes d where d.order_id = o.id and d.status in ('open','under_review'))),
        'to_review', count(*) filter (where o.status in ('delivered','completed') and o.delivered_at > now() - interval '90 days'
                                     and not exists (select 1 from public.reviews r where r.order_id = o.id)),
        'total', count(*))
      from public.orders o where o.buyer_id = v_uid),
    'favorites', (select jsonb_build_object('count', count(*),
        'image', (select private.product_card(f2.product_id) ->> 'image' from public.favorites f2 where f2.user_id = v_uid
                   order by f2.created_at desc limit 1))
      from public.favorites f where f.user_id = v_uid),
    'history', (select jsonb_build_object('count', count(distinct v.product_id),
        'image', (select private.product_card(v2.product_id) ->> 'image' from public.product_views v2 where v2.viewer = v_uid::text
                   order by v2.seen_at desc limit 1))
      from public.product_views v where v.viewer = v_uid::text),
    'coupons', (select count(*) from public.coupon_claims cc join public.coupons c on c.id = cc.coupon_id
                 where cc.user_id = v_uid and cc.order_id is null and c.is_active and (c.ends_at is null or c.ends_at > now())),
    'following', (select count(*) from public.store_follows sf where sf.user_id = v_uid),
    'rfqs', (select count(*) from public.rfqs r where r.buyer_id = v_uid and r.status in ('open','quoted')),
    'tracking', (
      select jsonb_build_object('order_id', o.id, 'number', o.number, 'status', coalesce(e.status::text, o.status::text),
               'location', e.location, 'note', e.note, 'at', coalesce(e.created_at, o.updated_at),
               'image', (select private.product_card(i.product_id) ->> 'image' from public.order_items i
                          where i.order_id = o.id and i.product_id is not null limit 1))
        from public.orders o
        left join public.shipments sh on sh.order_id = o.id
        left join lateral (select se.* from public.shipment_events se where se.shipment_id = sh.id order by se.created_at desc limit 1) e on true
       where o.buyer_id = v_uid and o.status in ('paid','preparing','shipped')
       order by coalesce(e.created_at, o.updated_at) desc limit 1)
  ) into v;
  return v;
end $$;

-- Pastilles des onglets : messages non lus, notifications non lues (commandes à part), articles du panier
create or replace function public.unread_counts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then '{}'::jsonb else jsonb_build_object(
    'messages', (select coalesce(sum(case when c.buyer_id = auth.uid() then c.buyer_unread else c.store_unread end), 0)
                   from public.conversations c
                  where c.buyer_id = auth.uid() or c.store_id in (select sm.store_id from public.store_members sm where sm.user_id = auth.uid())),
    'orders', (select count(*) from public.notifications n where n.user_id = auth.uid() and n.read_at is null
                 and private.notify_group(n.kind) = 'orders'),
    'notifications', (select count(*) from public.notifications n where n.user_id = auth.uid() and n.read_at is null
                        and private.notify_group(n.kind) <> 'orders'),
    'cart', (select count(*) from public.cart_items ci where ci.user_id = auth.uid()),
    'support', (select count(*) from public.support_tickets t where t.user_id = auth.uid() and t.status = 'pending')) end;
$$;

-- Liste des conversations (filtres : all, unread, ordered, label, archived ; recherche dans les noms et le dernier message)
create or replace function public.my_conversations(p_filter text default 'all', p_label text default null, p_query text default null,
                                                   p_limit int default 30, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (
    select c.*, (c.buyer_id = auth.uid()) as as_buyer from public.conversations c
     where auth.uid() is not null
       and (c.buyer_id = auth.uid() or c.store_id in (select sm.store_id from public.store_members sm where sm.user_id = auth.uid()))),
  convs as (
    select m.*, s.name as store_name, s.logo_path, s.contact_name, s.contact_avatar_path, s.status as store_status,
           pr.full_name as buyer_name,
           (case when m.as_buyer then m.buyer_unread else m.store_unread end) as unread,
           (case when m.as_buyer then m.buyer_archived else m.store_archived end) as archived,
           exists (select 1 from public.orders o where o.buyer_id = m.buyer_id and o.store_id = m.store_id) as ordered,
           (select coalesce(jsonb_agg(t.label order by t.label), '[]'::jsonb) from public.conversation_tags t
             where t.conversation_id = m.id and t.user_id = auth.uid()) as labels,
           (select mm.ai_generated from public.messages mm where mm.conversation_id = m.id order by mm.created_at desc limit 1) as last_ai
      from mine m join public.stores s on s.id = m.store_id left join public.profiles pr on pr.id = m.buyer_id)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'role', case when r.as_buyer then 'buyer' else 'seller' end, 'store_id', r.store_id,
      'title', case when r.as_buyer then coalesce(nullif(r.contact_name, ''), r.store_name) else coalesce(r.buyer_name, '—') end,
      'subtitle', case when r.as_buyer then case when nullif(r.contact_name, '') is not null then r.store_name end else r.store_name end,
      'avatar', case when r.as_buyer then coalesce(r.contact_avatar_path, r.logo_path) end,
      'avatar_bucket', 'store-assets', 'verified', r.store_status = 'verified',
      'product', (select private.product_card(r.product_id)),
      'last_message_at', r.last_message_at, 'preview', r.last_message_preview, 'kind', r.last_message_kind, 'last_ai', coalesce(r.last_ai, false),
      'unread', r.unread, 'archived', r.archived, 'ordered', r.ordered, 'labels', r.labels)
    order by r.last_message_at desc, r.id), '[]'::jsonb)
  from (select * from convs r
         where (case coalesce(p_filter, 'all')
                  when 'unread' then r.unread > 0 and not r.archived
                  when 'ordered' then r.ordered and not r.archived
                  when 'label' then r.labels ? coalesce(p_label, '')
                  when 'archived' then r.archived
                  else not r.archived end)
           and (coalesce(trim(p_query), '') = '' or r.store_name ilike '%' || p_query || '%'
                or coalesce(r.contact_name, '') ilike '%' || p_query || '%' or coalesce(r.buyer_name, '') ilike '%' || p_query || '%'
                or coalesce(r.last_message_preview, '') ilike '%' || p_query || '%')
         order by r.last_message_at desc, r.id
         limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0)) r;
$$;

-- En-tête de la discussion : interlocuteur, heure locale, réactivité, produit, commandes passées
create or replace function public.conversation_info(p_conv uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.conversations%rowtype; s public.stores%rowtype; v_buyer boolean; v_stats jsonb;
begin
  select * into c from public.conversations where id = p_conv;
  if not found or not private.is_conversation_party(p_conv) then
    raise exception 'Conversation introuvable' using errcode = '42501';
  end if;
  select * into s from public.stores where id = c.store_id;
  v_buyer := c.buyer_id = auth.uid();
  v_stats := private.store_stats(s.id);
  return jsonb_build_object(
    'id', c.id, 'role', case when v_buyer then 'buyer' else 'seller' end,
    'store', private.store_public(s) || jsonb_build_object(
        'active_recently', v_stats -> 'active_recently', 'response_minutes', v_stats -> 'response_minutes',
        'owner_id', s.owner_id),
    'buyer', case when not v_buyer then (select jsonb_build_object('id', p.id, 'name', p.full_name, 'country_code', p.country_code, 'lang', p.lang)
                                           from public.profiles p where p.id = c.buyer_id) end,
    'my_lang', (select p.lang from public.profiles p where p.id = auth.uid()),
    'product', private.product_card(c.product_id),
    'ordered', exists (select 1 from public.orders o where o.buyer_id = c.buyer_id and o.store_id = c.store_id),
    'delivered_order', (select o.id from public.orders o where o.buyer_id = c.buyer_id and o.store_id = c.store_id
                          and o.status in ('delivered','completed') and not exists (select 1 from public.reviews r where r.order_id = o.id)
                         order by o.delivered_at desc nulls last limit 1),
    'labels', (select coalesce(jsonb_agg(t.label order by t.label), '[]'::jsonb) from public.conversation_tags t
                where t.conversation_id = c.id and t.user_id = auth.uid()),
    'archived', case when v_buyer then c.buyer_archived else c.store_archived end);
end $$;

-- =====================================================================
-- 14. Coupons : boutique, réclamation, portefeuille de l'acheteur
-- =====================================================================
create or replace function private.coupon_open(c public.coupons) returns boolean
language sql stable set search_path = '' as $$
  select c.is_active and c.starts_at <= now() and (c.ends_at is null or c.ends_at > now())
     and (c.usage_limit is null or c.used_count < c.usage_limit);
$$;

create or replace function private.coupon_json(c public.coupons) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'code', case when c.is_public then c.code end, 'title', c.title, 'store_id', c.store_id,
           'discount_type', c.discount_type, 'value', c.value, 'min_order', c.min_order, 'currency', c.currency,
           'starts_at', c.starts_at, 'ends_at', c.ends_at, 'open', private.coupon_open(c),
           'store', (select jsonb_build_object('id', s.id, 'name', s.name, 'logo_path', s.logo_path) from public.stores s where s.id = c.store_id));
$$;

create or replace function public.store_coupons(p_store uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.coupon_json(c) || jsonb_build_object(
           'claimed', exists (select 1 from public.coupon_claims cc where cc.coupon_id = c.id and cc.user_id = auth.uid()))
         order by c.value desc, c.created_at), '[]'::jsonb)
    from public.coupons c join public.stores s on s.id = c.store_id
   where c.store_id = p_store and s.status = 'verified' and c.is_public and private.coupon_open(c);
$$;

create or replace function public.claim_coupon(p_coupon uuid default null, p_code text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); c public.coupons%rowtype; v_claim uuid; v_n int;
begin
  if v_uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if p_coupon is not null then
    select * into c from public.coupons where id = p_coupon and is_public;
  else
    select * into c from public.coupons where code = upper(btrim(coalesce(p_code, '')));
  end if;
  if not found or c.store_id is null or not exists (select 1 from public.stores s where s.id = c.store_id and s.status = 'verified') then
    raise exception 'Coupon introuvable' using errcode = '22023';
  end if;
  if not private.coupon_open(c) then raise exception 'Ce coupon n''est plus disponible' using errcode = '22023'; end if;
  if private.is_store_member(c.store_id) then raise exception 'C''est un coupon de votre propre boutique' using errcode = '22023'; end if;
  select count(*) into v_n from public.coupon_claims where coupon_id = c.id and user_id = v_uid;
  if v_n >= c.per_user_limit then raise exception 'Vous avez déjà ce coupon' using errcode = '22023'; end if;
  insert into public.coupon_claims (coupon_id, user_id) values (c.id, v_uid) returning id into v_claim;
  return private.coupon_json(c) || jsonb_build_object('claim_id', v_claim);
end $$;

create or replace function public.my_coupons() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.coupon_json(c) || jsonb_build_object(
           'claim_id', cc.id, 'claimed_at', cc.claimed_at, 'used_at', cc.used_at, 'order_id', cc.order_id,
           'state', case when cc.order_id is not null then 'used' when private.coupon_open(c) then 'available' else 'expired' end)
         order by (cc.order_id is null and private.coupon_open(c)) desc, c.ends_at nulls last, cc.claimed_at desc), '[]'::jsonb)
    from public.coupon_claims cc join public.coupons c on c.id = cc.coupon_id
   where cc.user_id = auth.uid();
$$;

-- =====================================================================
-- 15. Paiement de la sélection du panier : une commande par boutique, coupon facultatif par boutique,
--     prix recalculés par la base (paliers), adresse de livraison obligatoire
-- =====================================================================
create or replace function public.checkout_cart(p_items uuid[], p_address jsonb, p_coupons jsonb default '{}'::jsonb)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_rate numeric; v_orders uuid[] := '{}'; v_store uuid; v_owner uuid; v_order uuid;
  v_cur text; v_sub numeric(14,2); v_disc numeric(14,2); v_price numeric(14,2); v_claim uuid; c public.coupons%rowtype; r record;
  v_addr jsonb;
begin
  if v_uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if coalesce(cardinality(p_items), 0) = 0 then raise exception 'Choisissez au moins un article' using errcode = '22023'; end if;
  v_addr := jsonb_strip_nulls(jsonb_build_object(
    'full_name', left(btrim(p_address ->> 'full_name'), 120), 'phone', left(btrim(p_address ->> 'phone'), 40),
    'country_code', upper(coalesce(nullif(btrim(p_address ->> 'country_code'), ''), 'CD')),
    'city', left(btrim(p_address ->> 'city'), 120), 'commune', left(btrim(p_address ->> 'commune'), 120),
    'street', left(btrim(p_address ->> 'street'), 200), 'details', left(btrim(p_address ->> 'details'), 300)));
  if coalesce(v_addr ->> 'full_name', '') = '' or coalesce(v_addr ->> 'phone', '') = '' or coalesce(v_addr ->> 'city', '') = '' then
    raise exception 'Adresse de livraison incomplète : nom, téléphone et ville sont requis' using errcode = '22023';
  end if;
  select coalesce((value #>> '{}')::numeric, 0) into v_rate from public.platform_settings where key = 'commission_rate';
  v_rate := coalesce(v_rate, 0);
  for v_store in
    select distinct p.store_id from public.cart_items ci join public.products p on p.id = ci.product_id
     where ci.user_id = v_uid and ci.id = any (p_items) order by p.store_id
  loop
    select owner_id into v_owner from public.stores where id = v_store and status = 'verified';
    if not found then raise exception 'Une boutique de votre sélection est indisponible' using errcode = '22023'; end if;
    if private.is_store_member(v_store) then raise exception 'C''est votre propre boutique' using errcode = '22023'; end if;
    v_order := null; v_cur := null; v_sub := 0;
    for r in select ci.id, ci.qty, ci.variant_id, pv.name as variant_name, p.id as product_id, p.title, p.moq, p.currency, p.status
               from public.cart_items ci
               join public.products p on p.id = ci.product_id
               left join public.product_variants pv on pv.id = ci.variant_id and pv.product_id = p.id
              where ci.user_id = v_uid and ci.id = any (p_items) and p.store_id = v_store order by ci.created_at loop
      if r.status <> 'published' then raise exception '« % » n''est plus disponible', r.title using errcode = '22023'; end if;
      if r.variant_id is not null and r.variant_name is null then raise exception 'Option invalide pour « % »', r.title using errcode = '22023'; end if;
      if r.qty < r.moq then raise exception 'Commande minimale pour « % » : %', r.title, r.moq using errcode = '22023'; end if;
      if v_cur is null then v_cur := r.currency;
      elsif v_cur <> r.currency then raise exception 'Produits en devises différentes : commandez-les séparément' using errcode = '22023'; end if;
      v_price := null;
      select unit_price into v_price from public.price_tiers where product_id = r.product_id and min_qty <= r.qty order by min_qty desc limit 1;
      if v_price is null then raise exception 'Prix indisponible pour « % »', r.title using errcode = '22023'; end if;
      if v_order is null then
        insert into public.orders (buyer_id, store_id, currency, subtotal, total, commission_rate, shipping_address)
        values (v_uid, v_store, v_cur, 0, 0, v_rate, v_addr) returning id into v_order;
      end if;
      insert into public.order_items (order_id, product_id, description, quantity, unit_price)
      values (v_order, r.product_id, left(r.title || coalesce(' — ' || r.variant_name, ''), 300), r.qty, v_price);
      v_sub := v_sub + round(r.qty * v_price, 2);
    end loop;
    -- Coupon de cette boutique (facultatif) : validé ici, jamais sur la parole de l'application
    v_disc := 0; c := null;
    v_claim := private.try_uuid(p_coupons ->> v_store::text);
    if v_claim is not null then
      select cp.* into c from public.coupon_claims cc join public.coupons cp on cp.id = cc.coupon_id
       where cc.id = v_claim and cc.user_id = v_uid and cc.order_id is null for update of cc;
      if not found then raise exception 'Coupon indisponible' using errcode = '22023'; end if;
      if c.store_id is distinct from v_store then raise exception 'Ce coupon ne s''applique pas à cette boutique' using errcode = '22023'; end if;
      if not private.coupon_open(c) then raise exception 'Ce coupon a expiré' using errcode = '22023'; end if;
      if c.currency is not null and c.currency <> v_cur then
        raise exception 'Ce coupon est en % : il ne s''applique pas à une commande en %', c.currency, v_cur using errcode = '22023';
      end if;
      if v_sub < c.min_order then raise exception 'Commande minimale du coupon : % %', c.min_order, coalesce(c.currency, v_cur) using errcode = '22023'; end if;
      v_disc := case when c.discount_type = 'percent' then round(v_sub * c.value / 100, 2) else least(c.value, v_sub) end;
      update public.coupon_claims set order_id = v_order, used_at = now() where id = v_claim;
      update public.coupons set used_count = used_count + 1 where id = c.id;
    end if;
    update public.orders set subtotal = v_sub, discount_amount = v_disc, total = v_sub - v_disc,
           commission_amount = round((v_sub - v_disc) * v_rate, 2), coupon_id = c.id
     where id = v_order;
    delete from public.cart_items ci using public.products p
     where ci.product_id = p.id and ci.user_id = v_uid and ci.id = any (p_items) and p.store_id = v_store;
    perform private.notify(v_owner, 'order_created', 'Nouvelle commande', null, jsonb_build_object('order_id', v_order));
    v_orders := v_orders || v_order;
  end loop;
  if cardinality(v_orders) = 0 then raise exception 'Articles introuvables dans votre panier' using errcode = '22023'; end if;
  return v_orders;
end $$;

-- =====================================================================
-- 16. Demande de devis à plusieurs fournisseurs : jusqu'à 10 boutiques vérifiées de la catégorie
-- =====================================================================
create or replace function public.create_multi_rfq(p_category uuid, p_title text, p_quantity int, p_unit text,
                                                   p_destination text, p_note text default null, p_max int default 5)
returns int language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_batch uuid := gen_random_uuid(); v_n int := 0; v_conv uuid; v_rfq uuid; s record;
        v_title text := left(btrim(coalesce(p_title, '')), 160); v_body text;
begin
  if v_uid is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if char_length(v_title) < 3 then raise exception 'Décrivez le produit recherché' using errcode = '22023'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Quantité invalide' using errcode = '22023'; end if;
  if coalesce(trim(p_destination), '') = '' then raise exception 'Indiquez la ville de livraison' using errcode = '22023'; end if;
  if (select count(distinct r.batch_id) from public.rfqs r
       where r.buyer_id = v_uid and r.batch_id is not null and r.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'Limite atteinte : 5 demandes groupées par jour' using errcode = '22023';
  end if;
  v_body := v_title || ' — ' || p_quantity || coalesce(' ' || nullif(btrim(p_unit), ''), '')
            || coalesce(E'\n' || nullif(left(btrim(coalesce(p_note, '')), 1800), ''), '');
  for s in
    select st.id, st.owner_id from public.stores st
     where st.status = 'verified' and st.owner_id <> v_uid and not private.is_store_member(st.id)
       and exists (select 1 from public.products p where p.store_id = st.id and p.status = 'published'
                     and (p_category is null or p.category_id = p_category
                          or p.category_id in (select c.id from public.categories c where c.parent_id = p_category)))
     order by st.rating desc, st.rating_count desc, st.buyers_count desc, st.followers_count desc, st.created_at
     limit least(greatest(coalesce(p_max, 5), 1), 10)
  loop
    insert into public.conversations (buyer_id, store_id) values (v_uid, s.id)
    on conflict (buyer_id, store_id) do update set last_message_at = public.conversations.last_message_at
    returning id into v_conv;
    insert into public.rfqs (buyer_id, store_id, conversation_id, quantity, destination, note, title, unit, batch_id)
    values (v_uid, s.id, v_conv, p_quantity, left(trim(p_destination), 200), left(p_note, 2000), v_title, nullif(btrim(p_unit), ''), v_batch)
    returning id into v_rfq;
    insert into public.messages (conversation_id, sender_id, kind, body, rfq_id) values (v_conv, v_uid, 'rfq', v_body, v_rfq);
    perform private.notify(s.owner_id, 'rfq_received', 'Nouvelle demande de devis', v_title,
                           jsonb_build_object('rfq_id', v_rfq, 'conversation_id', v_conv));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- =====================================================================
-- 17. Droits d'exécution
-- =====================================================================
revoke execute on function public.home_shortcuts(), public.my_history(int, int), public.clear_history(), public.account_summary(),
  public.unread_counts(), public.my_conversations(text, text, text, int, int), public.conversation_info(uuid),
  public.claim_coupon(uuid, text), public.my_coupons(), public.checkout_cart(uuid[], jsonb, jsonb),
  public.create_multi_rfq(uuid, text, int, text, text, text, int) from public, anon;
grant execute on function public.home_shortcuts(), public.my_history(int, int), public.clear_history(), public.account_summary(),
  public.unread_counts(), public.my_conversations(text, text, text, int, int), public.conversation_info(uuid),
  public.claim_coupon(uuid, text), public.my_coupons(), public.checkout_cart(uuid[], jsonb, jsonb),
  public.create_multi_rfq(uuid, text, int, text, text, text, int) to authenticated;
grant execute on function public.category_tiles(uuid), public.recommended_categories(int),
  public.feed_products(text, text, text, text, uuid, uuid, text, int, uuid[], int, int),
  public.feed_stores(text, text, text, text, uuid, int, int), public.trending_searches(int),
  public.inspired_products(text, int, int), public.store_coupons(uuid) to anon, authenticated;
revoke execute on function private.product_card(uuid), private.category_tile(uuid), private.coupon_json(public.coupons),
  private.coupon_open(public.coupons), private.notify_group(text) from public, anon, authenticated;
