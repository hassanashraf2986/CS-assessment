-- Doctors search for any part of a name, in any order. An index on the start of the name cannot
-- help with that, so PostgreSQL never used this one. It only made imports slightly slower.
-- docs/DATABASE.md explains why the search is fast enough without it.

DROP INDEX patients_search_name_idx;
