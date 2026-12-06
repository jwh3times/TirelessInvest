### Changed

- The docs now describe the `main` ruleset's Copilot code review rule. It asks Copilot to review
  each push to a pull request that is not a draft, but no Copilot review has appeared on this
  repository, so in practice it neither delays nor blocks a merge.
- `/land` now recognises an unresolved review thread as a cause of a merge `BLOCKED` with every
  check green. A CodeQL alert's comment on a line opens one, as on #109, and so would a Copilot
  review. `/land` stops and reports each thread, and resolves none.
