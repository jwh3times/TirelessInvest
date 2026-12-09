### Changed

- `docs/INFRASTRUCTURE.md` §10 step 5 now says the 1Password service account `TirelessInvest` is
  CI's alone: agents on a development machine, in any harness, use the owner's shared
  read-only `ai_read` account, set as the Windows user-level `OP_SERVICE_ACCOUNT_TOKEN`, so
  no repository file holds a token, and a script that must write a secret runs `op` as the owner.
