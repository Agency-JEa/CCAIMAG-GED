-- À passer sur un projet Supabase en ligne NEUF, AVANT la première migration.
-- Un projet en ligne peut ouvrir d'office toute nouvelle table et fonction à l'API ; le poste local
-- ne le fait pas (auto_expose_new_tables = false). Sans ce réglage, les droits par colonne des
-- migrations ne serviraient à rien : un agent pourrait modifier sa propre habilitation.
-- Même état que le poste local ; sans effet sur les tables déjà créées.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke select, insert, update, delete on tables from service_role;
alter default privileges for role postgres in schema public revoke select, usage on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated, service_role;
