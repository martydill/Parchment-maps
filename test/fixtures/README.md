# Test fixtures

`save-current.json` is a save written by the game itself on a fresh voyage
(map seed `fixture-seed`), captured from `localStorage` after the page-hide
autosave. Its explored-map image is replaced with a tiny placeholder. Tests
derive older save shapes from it by deleting fields.
