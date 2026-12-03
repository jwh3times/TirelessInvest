### Changed

- Account has the Night Desk look. Its Profile lists your email, the date you joined, what you can
  do (your permissions, as pills), how many backtests you've saved, and how your password was set.
  Below 760px a value too wide for its row, such as the permissions, drops under its label, with
  no sideways scrolling on a phone.
- Account's Appearance picker offers System, Light and Dark as cards, each with a preview of that
  look and a tick on your choice. It sets the same saved choice as the header's theme button, so
  changing either changes both. Deleting your account still asks you to type your email, and works
  as before.
- `GET /me` also returns the account's creation time (`created_at`) and how many backtests the
  caller has saved (`backtest_count`).
