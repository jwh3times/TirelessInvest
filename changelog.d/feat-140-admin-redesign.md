### Changed

- Admin has the Night Desk look, labelled "Owner only", with Users & permissions, Feature flags and
  Audit log as tabs. The open tab is kept in the address, so a reload stays on it.
- Users & permissions opens with four tiles: users, users active this week (signed in within the
  last 7 days), backtests saved, and suspended users, meaning invited users with no permissions
  left. The users table marks the admin and each suspended user, and gives each last sign-in as
  "today", "yesterday" or "N days ago", then as a date. Restoring any permission removes the
  suspended mark. The table scrolls inside its panel on a phone.
- Each feature flag is a card with an on/off switch ("On for everyone" or "Off globally") and
  Delete. Each per-user override is a pill that keeps its own Flip and remove buttons, and adding
  an override works as before.
- The audit log reads as plain text instead of raw JSON: who changed what, with users named by
  email, for every kind of admin change it records.
