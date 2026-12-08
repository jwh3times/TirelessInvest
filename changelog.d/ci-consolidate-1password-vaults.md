### Changed

- The release workflow reads the Cloudflare Pages deploy token from the `TirelessInvest` 1Password
  vault, where the other production values are, instead of a separate `TirelessInvest CI` vault.
  Its `OP_SERVICE_ACCOUNT_TOKEN` now belongs to a new service account that can read that vault, so
  a leaked CI token now exposes every production value, not only the Cloudflare token.
  `docs/INFRASTRUCTURE.md` §5.3 and step 5 say the same.
