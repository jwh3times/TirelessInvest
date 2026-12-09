### Fixed

- No page can be widened by a hidden screen-reader label inside a box that scrolls sideways, the
  bug that made History scroll sideways on desktop in 0.8.25. That fix covered History's table
  only; every scrolling box in the web app's stylesheet now keeps such labels inside it: tables,
  chip and pill rows, the phone status strip, the command palette's results and the admin tables.
  No page overflowed before this change, in a check of every page at 390px and 1024px in both
  themes; it stops the next one. A test now fails when a scrolling box is added without it.
