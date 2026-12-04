-- W44 Phase 0, Schritt 1 (nur lesen): Welche Auto-Texte stehen in alten Terminen, und was würde dazu passen?
-- Ergebnis an Serband: Er entscheidet, welcher Text zu welchem Auto gehört. Danach scripts/sql/w44-2-zuordnung.sql füllen.
-- „vorschlag“ ist nur ein Vorschlag (genau ein Auto mit gleichem Namen); leer = kein eindeutiger Treffer.
select x.fahrschule_id, x.text_im_termin, x.termine, x.davon_kuenftig, x.erster, x.letzter, x.vorschlag_id,
       (select f.name from public.fahrschule_fahrzeuge f where f.id = x.vorschlag_id) as vorschlag_name
  from (select t.fahrschule_id,
               btrim(t.fahrzeug)                                         as text_im_termin,
               count(*)                                                  as termine,
               count(*) filter (where t.datum >= (now() at time zone 'Europe/Berlin')::date)           as davon_kuenftig,
               min(t.datum)                                              as erster,
               max(t.datum)                                              as letzter,
               public.fahrzeug_id_aus_text(t.fahrschule_id, btrim(t.fahrzeug)) as vorschlag_id
          from public.kalender_termine t
         where nullif(btrim(t.fahrzeug), '') is not null
           and t.fahrzeug_id is null
         group by t.fahrschule_id, btrim(t.fahrzeug)) x
 order by x.fahrschule_id, x.termine desc;

-- Die Autos zum Nachschlagen (id für die Zuordnung)
select fahrschule_id, id, name, typ, aktiv from public.fahrschule_fahrzeuge order by fahrschule_id, aktiv desc, name;
