### Changed

- `docs/agents/merging.md` records how to recognise a pull request whose CI never started because
  GitHub dropped its event during an Actions outage: no runs at all on the head, and the required
  checks missing, which waiting for the recovery doesn't fix. The remedy is an empty commit pushed
  to the branch, with the user's OK, since it moves the pull request's head.
