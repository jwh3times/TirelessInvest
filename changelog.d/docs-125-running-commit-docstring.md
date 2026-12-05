### Changed

- The comment on the API's `running_commit()` now covers deploys started by hand. That function
  returns the commit `/health` reports. A push-triggered deploy builds the merge before its tag
  exists. A deploy started by hand can build a release's stamp commit, which carries no tag; its
  version is the tag on its first parent. The API's behavior is unchanged.
