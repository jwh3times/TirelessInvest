### Changed

- The workspace settings and the migrations workflow in `docs/INFRASTRUCTURE.md` now agree with
  the guard on `supabase db reset`. The command wipes the local database, so the guard asks before
  it runs. Its one use is testing a new migration locally, on the owner's word. It stays on the
  list of commands an agent never runs on its own, such as during end-of-session cleanup.
