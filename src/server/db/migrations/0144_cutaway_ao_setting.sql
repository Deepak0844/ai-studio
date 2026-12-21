-- Cutaway 3D crevice shadows: off by default. Every registry setting has a seeded row.
insert into settings (key, value, updated_by) values ('cutaway.ao', 'false', 'system') on conflict (key) do nothing;
