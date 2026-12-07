# Third-party notices

This application bundles the following third-party components. All are
distributed unmodified. Versions are pinned and verified by SHA-256 in
`scripts/fetch-binaries.sh`; the same values are recorded in
`public/runtime/VERSIONS.txt` after fetching, and inside the built package at
`web/runtime/VERSIONS.txt`.

## ExifTool 13.65

- Upstream: https://github.com/exiftool/exiftool (Tag `13.65`, commit
  `7326db194efdfa620d16994b3e33e536850490dc`)
- Website: https://exiftool.org/
- Copyright 2003-2026, Phil Harvey.
- License: the same terms as Perl itself — either the Perl Artistic License or
  the GNU GPL. This distribution relies on the GNU GPLv3; the GPLv3 text is the
  root `LICENSE` file and is also bundled at `web/licenses/exiftool-LICENSE`
  and `web/runtime/exiftool/LICENSE`.
- Included in the package: the `exiftool` CLI script, the `lib/` Perl modules,
  `LICENSE`, and `README`. Full corresponding source is the upstream repository
  at the pinned tag; no patches are applied.
- Fetch SHA-256 of the pinned tag archive:
  `540b8f51ab3ac610742b19229cafc3e2bf264ad8b7b99333b0a3947b5e30f22a`.

## Relocatable Perl 5.42.2 (Linux x86_64)

- Build source: https://github.com/skaji/relocatable-perl (release `5.42.2.0`)
- Archive: `perl-linux-amd64.tar.gz`
  sha256 `18d9dc642abbf94bfb9871ae4dbddd8477984557c627a9ffcf83c834935f681f`
- License: the Perl 5 license — Artistic License or GNU GPL. This distribution
  relies on the GNU GPLv3.
- Corresponding source for Perl 5.42.2:
  https://www.cpan.org/src/5.0/perl-5.42.2.tar.gz (verified reachable
  2026-12-07). The package ships the relocatable binary only; it does not
  contain the Perl source archive.
- Purpose: runs the ExifTool CLI on Dopame OS without depending on a system Perl.

## CPAN modules inside the Perl runtime

The relocatable Perl archive includes these distributions. They are not
separate downloads and have no per-module license file in the archive.

| Module | Version | Author | License declared in metadata |
|---|---|---|---|
| `App::cpanminus` | 1.7049 | Tatsuhiko Miyagawa | `perl_5` (Artistic or GPL) |
| `App::ChangeShebang` | 0.10 | Shoichi Kaji | `perl_5` (Artistic or GPL) |

## `@acde/api` / `.acde-sdk` 1.2.3

- Source: the `.acde-sdk/` directory committed in this repository.
- License: `AGPL-3.0-only`; the full text is `.acde-sdk/LICENSE`.
- It is a development dependency only (`devDependencies` in `package.json`) and
  provides type declarations. **It is not included in the built application
  package**, so it is not redistributed in the Release archive. It is listed
  here so the repository's own dependency set is fully accounted for.

## Package-level notice gaps

The Release package (`app-exiftool-lora-sys-e77943a.zip`) contains the ExifTool
GPLv3 text twice but does not contain:

- the MIT text for the adapter code (it lives in this repository as
  `LICENSE-MIT`);
- a copy of this `THIRD_PARTY_NOTICES.md`;
- the Perl 5 Artistic/GPL license texts or the Perl source offer;
- license texts or notices for `App::cpanminus` and `App::ChangeShebang`;
- a `license` field in the package `package.json` (its `version` is `0.0.0`).

The repository provides these texts and the source pointers. The GPLv3 and
Artistic obligations are met by the repository copy of the license texts and
by the upstream source pointers above; the missing in-package copies are a
distribution-hygiene gap, not an unknown-license component. Closing it requires
a new build and Release, which this docs-only change deliberately does not do.

## Notes

- ExifTool's optional recommendations (Archive::Zip, Compress::Raw::Lzma,
  IO::Compress::Brotli, and similar) are not bundled. They only extend support
  for some archive and compressed formats; core photo formats (JPEG, TIFF, PNG,
  HEIC, and the common RAW files) do not need them. The runtime ships the core
  modules ExifTool needs: Compress::Zlib, Digest::MD5, Digest::SHA,
  IO::Compress::RawDeflate, IO::Uncompress::RawInflate, Time::HiRes,
  Unicode::Normalize, and Encode.
- No bundled component has an unknown or unlicensed status. The gaps above are
  missing notice copies, not missing grants.
