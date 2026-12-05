### Changed

- The agent notes no longer name the pinned Supabase CLI version, which had fallen out of date. The
  root `package.json` records it, and Dependabot moves it on each CLI release. The local-stack
  advice to leave `SUPABASE_JWT_SECRET` unset now says it was first seen with CLI 3.1.0, rather
  than calling 3.1.0 the pinned version.
