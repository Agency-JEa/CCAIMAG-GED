-- Données de démonstration LOCALES uniquement. Jamais en recette ni en production.
-- Les services sont provisoires (déduits du plan de classement du mémoire) en attendant
-- l'organigramme réel de la Chambre.
--
-- Comptes de test : un par profil, tous avec le mot de passe ci-dessous.
--   Mot de passe : Demo-Ccaimag-2026
--   admin@ccaimag.test            Administrateur technique
--   dg@ccaimag.test               Direction générale
--   chef.formalites@ccaimag.test  Chef de service (Formalités)
--   courrier@ccaimag.test         Agent du courrier
--   agent.formalites@ccaimag.test Agent de service (Formalités)
--   referent@ccaimag.test         Référent documentaire
--   consulaire@ccaimag.test       Agent du fichier consulaire
--   resp.consulaire@ccaimag.test  Responsable du fichier consulaire (statuts, imports, exports)
--   inactif@ccaimag.test          Compte désactivé (ne doit rien voir)

insert into public.departments (code, name, description) values
  ('DG', 'Direction générale', 'Provisoire'),
  ('COUR', 'Bureau du courrier', 'Provisoire'),
  ('RESS', 'Ressortissants et fichier consulaire', 'Provisoire'),
  ('FORM', 'Formalités et services aux entreprises', 'Provisoire'),
  ('APPUI', 'Appui et promotion économique', 'Provisoire'),
  ('INFO', 'Information économique', 'Provisoire'),
  ('PART', 'Partenariats et coopération', 'Provisoire'),
  ('RH', 'Ressources humaines', 'Provisoire'),
  ('FIN', 'Finances et comptabilité', 'Provisoire'),
  ('MGSI', 'Moyens généraux et système d''information', 'Provisoire');

do $$
declare
  demo record;
  uid uuid;
begin
  for demo in
    select * from (values
      ('admin@ccaimag.test', 'Aimé Nzé', 'Administrateur système', 'MGSI', 'admin_technique', 1, true),
      ('dg@ccaimag.test', 'Brigitte Ondo', 'Directrice générale', 'DG', 'direction_generale', 4, true),
      ('chef.formalites@ccaimag.test', 'Christian Mba', 'Chef du service Formalités', 'FORM', 'chef_service', 3, true),
      ('courrier@ccaimag.test', 'Diane Moussavou', 'Agent du courrier', 'COUR', 'agent_courrier', 2, true),
      ('agent.formalites@ccaimag.test', 'Éric Nguema', 'Agent Formalités', 'FORM', 'agent_service', 2, true),
      ('referent@ccaimag.test', 'Fanny Obame', 'Référente documentaire', 'MGSI', 'referent_documentaire', 2, true),
      ('consulaire@ccaimag.test', 'Hervé Mintsa', 'Agent du fichier consulaire', 'RESS', 'agent_consulaire', 2, true),
      ('resp.consulaire@ccaimag.test', 'Irène Koumba', 'Responsable du fichier consulaire', 'RESS', 'responsable_consulaire', 2, true),
      ('inactif@ccaimag.test', 'Gaston Ella', 'Ancien agent', 'FORM', 'agent_service', 2, false)
    ) as t (email, full_name, job_title, dept, role_code, clearance, active)
  loop
    uid := gen_random_uuid();

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token
    ) values (
      '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
      demo.email, extensions.crypt('Demo-Ccaimag-2026', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', demo.full_name),
      now(), now(), '', '', '', ''
    );

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), uid, uid::text,
      jsonb_build_object('sub', uid::text, 'email', demo.email, 'email_verified', true),
      'email', now(), now(), now()
    );

    update public.profiles
      set job_title = demo.job_title, clearance_rank = demo.clearance, is_active = demo.active
      where id = uid;

    insert into public.department_members (user_id, department_id, is_primary)
    select uid, d.id, true from public.departments d where d.code = demo.dept;

    insert into public.user_roles (user_id, role_id, department_id)
    select uid, r.id,
      case when demo.role_code in ('chef_service', 'agent_service')
        then (select d.id from public.departments d where d.code = demo.dept) end
    from public.roles r where r.code = demo.role_code;
  end loop;

  update public.departments d set head_user_id = p.id
  from public.profiles p
  where (d.code, p.email) in (('DG', 'dg@ccaimag.test'), ('FORM', 'chef.formalites@ccaimag.test'));
end $$;

-- Entreprises fictives de démonstration (noms inventés, aucune entreprise réelle).
do $$
declare
  v_id uuid;
begin
  insert into public.companies (consular_number, legal_name, trade_name, legal_form_code, sector_code,
    founded_on, registered_on, tax_id, address, city, province_code, phone, email, legal_representative,
    manager_name, manager_phone, notes)
  values
    ('CONS-DEMO-0001', 'Okoumé Transformation Démo SA', 'OTD', 'SA', 'IND', '2011-03-14', '2011-06-01', 'DEMO-NIF-0001',
     'Zone industrielle d''Oloumi', 'Libreville', 'EST', '+241 01 00 00 01', 'contact@otd.demo', 'Paul Ndong', 'Sylvie Ndong', '+241 01 00 00 11', 'Fiche de démonstration.'),
    ('CONS-DEMO-0002', 'Comptoir Ogooué Démo SARL', 'Comptoir Ogooué', 'SARL', 'COM', '2015-09-02', '2016-01-12', 'DEMO-NIF-0002',
     'Boulevard du Bord de mer', 'Port-Gentil', 'OGM', '+241 01 00 00 02', 'info@comptoir.demo', 'Marie Ella', null, null, null),
    ('CONS-DEMO-0003', 'Ferme Woleu Démo', null, 'EI', 'AGR', '2019-05-20', '2019-07-03', null,
     'Route d''Oyem', 'Bitam', 'WNT', '+241 01 00 00 03', null, 'Jean Obiang', null, null, null),
    ('CONS-DEMO-0004', 'Minéraux de l''Est Démo SAS', 'MED', 'SAS', 'MIN', '2008-11-30', '2009-02-15', 'DEMO-NIF-0004',
     'Quartier Potos', 'Moanda', 'HOG', '+241 01 00 00 04', 'direction@med.demo', 'Claire Mboumba', 'Luc Mboumba', '+241 01 00 00 14', null),
    ('CONS-DEMO-0005', 'Atelier Bois Sculpté Démo', null, 'EI', 'ART', '2021-01-10', '2021-03-22', null,
     'Marché du Mont-Bouët', 'Libreville', 'EST', null, null, 'Rose Nzamba', null, null, null),
    ('CONS-DEMO-0006', 'Lambaréné Logistique Démo SARL', 'L2D', 'SARL', 'SER', '2017-04-04', '2017-08-30', 'DEMO-NIF-0006',
     'Quartier Isaac', 'Lambaréné', 'MOG', '+241 01 00 00 06', 'l2d@logistique.demo', 'Alain Moussavou', null, null, null);

  insert into public.company_activities (company_id, activity_code, is_main)
  select c.id, a.code, a.main from (values
    ('CONS-DEMO-0001', 'IND_BOI', true), ('CONS-DEMO-0001', 'COM_IMP', false),
    ('CONS-DEMO-0002', 'COM_GEN', true), ('CONS-DEMO-0003', 'AGR_VIV', true),
    ('CONS-DEMO-0004', 'MIN_EXT', true), ('CONS-DEMO-0005', 'ART_MET', true),
    ('CONS-DEMO-0006', 'SER_TRA', true)
  ) as a (num, code, main)
  join public.companies c on c.consular_number = a.num;

  insert into public.company_contacts (company_id, full_name, role, phone, email, is_primary)
  select c.id, 'Sylvie Ndong', 'Directrice administrative', '+241 01 00 00 11', 'sylvie@otd.demo', true
  from public.companies c where c.consular_number = 'CONS-DEMO-0001';

  insert into public.company_memberships (company_id, year, status, paid_on, receipt_reference)
  select c.id, 2026, 'paid', '2026-02-10', 'DEMO-REC-001' from public.companies c where c.consular_number = 'CONS-DEMO-0001';
  insert into public.company_memberships (company_id, year, status)
  select c.id, 2026, 'due' from public.companies c where c.consular_number = 'CONS-DEMO-0002';

  -- Une radiation de démonstration, avec son motif.
  perform set_config('ccaimag.status_reason', 'Cessation d''activité déclarée (démonstration).', true);
  update public.companies set status = 'struck_off' where consular_number = 'CONS-DEMO-0005';
  perform set_config('ccaimag.status_reason', '', true);
end $$;
