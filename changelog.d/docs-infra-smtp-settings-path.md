### Changed

- The custom SMTP step in the deployment runbook and the README's deploy steps gives the
  Supabase dashboard's current path, **Authentication → Emails → SMTP Settings**. The runbook
  now records how production sends auth email: through Resend, from a sending domain verified in
  Cloudflare DNS (its records join the DNS table), with the settings and the sending-only key in
  1Password, and Supabase's 30-an-hour limit once custom SMTP is on (#57).
