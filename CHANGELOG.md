# Changelog

All notable changes to this project are documented in this file.

The format follows Keep a Changelog, and this project uses semantic versioning.

## [Unreleased]

### Added

- Project scaffold for the ExifTool migration (app id `exiftool`, Dopame OS Linux x86_64).
- `scripts/fetch-binaries.sh` pins and verifies the relocatable Perl runtime and the upstream ExifTool CLI by SHA-256.
- Migration and licensing audit in `docs/migration-audit.md`.
- First-stage technical validation record in `docs/minimal-validation.md`.
- Photo workspace: browse the Pictures place, preview photos, read grouped searchable metadata,
  edit capture time with an offset, remove GPS with confirmation, and process a batch with
  progress, cancel, and per-file results.
- Four new capabilities that the upstream CLI does not have: live tag search, before/after
  change diff, undo of the last write, and GPS map view. `docs/migration-audit.md` records
  the audit.
- `src/frontend/actions.js` handles the `inspect_photo`, `set_capture_time`, `remove_gps`, and
  `batch_process` actions declared in `acde.config.jsonc`. Actions take a granted root id and a
  path inside it (`root` defaults to `pictures`); absolute host paths are not used.
- Photos are loaded from the Pictures place or a folder the user picks. A picked folder becomes a
  writable granted root; a picked single file is read-only in Dopame, so the single-file and
  drag-and-drop entries were removed instead of bypassing the grant.

### Fixed

- Action handlers passed the file name in the `applyEdit` operation slot, so the backend rejected
  them with `Unknown update operation`.
- Directory batches passed list wrappers instead of photo sources, producing `undefined` names and
  a root-grant error.
- Inspected metadata showed the temporary working copy's `SourceFile` and `System:*` tags; the app
  now reports the real file name, size, modification time, and root-relative path.
- The package build rejected two Perl aliases that point outside the package; the fetch script
  removes them.
- The folder picker's writable root was not matched by the old filter, which reported no root.
