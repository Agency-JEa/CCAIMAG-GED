-- Tests : une fiche d'archive se met à jour (lieu de conservation) sans erreur de déclencheur.
-- Lancer : npx supabase test db
begin;
select plan(2);

insert into public.archive_records (document_id, location)
select d.id, 'Magasin test' from public.documents d
where not exists (select 1 from public.archive_records a where a.document_id = d.id)
limit 1;

select lives_ok(
  $$update public.archive_records set location = 'Magasin B, rayonnage 4'
    where document_id = (select document_id from public.archive_records order by archived_at desc limit 1)$$,
  'le lieu de conservation d''une fiche d''archive se modifie');
select is(
  (select count(*)::int from public.archive_records where location = 'Magasin B, rayonnage 4'),
  1, 'la modification est enregistrée');

select * from finish();
rollback;
