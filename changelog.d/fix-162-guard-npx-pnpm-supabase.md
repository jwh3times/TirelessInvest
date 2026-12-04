### Fixed

- The agent guard now stops the Supabase CLI commands it guards when they're run as
  `npx -y pnpm@10 exec supabase …`, the form the local-run notes recommend on a machine without
  pnpm 10. It also stops them run as `npx -y supabase …` or `pnpm dlx supabase …`. Before, those
  forms got past it: `supabase stop --no-backup` wasn't refused, and `supabase db reset` and
  `supabase db push --linked` ran without asking.
