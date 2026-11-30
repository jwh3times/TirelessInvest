### Added

- A theme button, in the header and on the sign-in and set-password pages, cycles System, Light
  and Dark. System follows the device's light or dark setting as it changes, and the choice is
  remembered in this browser.

### Changed

- The whole app takes on the Night Desk look: new dark and light colours, IBM Plex Sans for text
  and JetBrains Mono for numbers. The fonts ship with the app, so a page asks no third party for
  anything.
- Charts draw the strategy in the accent blue and the benchmark in amber, dashed, so the two are
  told apart without colour. The monthly-returns heat map keeps every cell's number readable in
  both themes.
- The web app's logic modules have tests, run with `pnpm test` in `web/` and in CI.
