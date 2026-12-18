-- A 90 s Realistic 3D film's drawing run was stopped at 45 minutes (USB-C film, 2026-12-18). 75 minutes, only where the
-- old default is still in place: an owner's own value is kept.
update settings set value = '4500', updated_at = now(), updated_by = 'system' where key = 'engine.build_timeout_s' and value = '2700';
