### Changed

- A local web build or typecheck no longer leaves the working tree dirty. The repository stops
  tracking `web/tsconfig.tsbuildinfo`, the incremental state `tsc -b` writes on every run, and
  ignores `*.tsbuildinfo`. The local-runs guide drops its tip to restore the file before staging.
