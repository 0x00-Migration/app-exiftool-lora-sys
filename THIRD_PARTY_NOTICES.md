# Third-party notices

This application bundles the following third-party components. All are
distributed unmodified. Versions are pinned and verified by SHA-256 in
`scripts/fetch-binaries.sh`; the same values are recorded in
`public/runtime/VERSIONS.txt` after fetching.

## ExifTool 13.65

- Upstream: https://github.com/exiftool/exiftool (Tag `13.65`, commit `7326db194efdfa620d16994b3e33e536850490dc`)
- Website: https://exiftool.org/
- Copyright 2003-2026, Phil Harvey.
- License: the same terms as Perl itself — either the Perl Artistic License or
  the GNU GPL (see the bundled `LICENSE` and `README` under `public/runtime/exiftool/`).
- Included files: the `exiftool` CLI script, the `lib/` Perl modules, `LICENSE`,
  and `README`. The full source is the upstream repository at the pinned tag.

## Relocatable Perl 5.42.2 (Linux x86_64)

- Source: https://github.com/skaji/relocatable-perl (release `5.42.2.0`)
- Archive: `perl-linux-amd64.tar.gz`
  sha256 `18d9dc642abbf94bfb9871ae4dbddd8477984557c627a9ffcf83c834935f681f`
- License: the Perl 5 license (Artistic License or GNU GPL). The Perl source
  terms are documented at https://dev.perl.org/licenses/.
- Purpose: runs the ExifTool CLI on Dopame OS without depending on a system Perl.

## Notes

- ExifTool's optional recommendations (Archive::Zip, Compress::Raw::Lzma,
  IO::Compress::Brotli, and similar) are not bundled. They only extend support
  for some archive and compressed formats; core photo formats (JPEG, TIFF, PNG,
  HEIC, and the common RAW files) do not need them. The runtime ships the core
  modules ExifTool needs: Compress::Zlib, Digest::MD5, Digest::SHA,
  IO::Compress::RawDeflate, IO::Uncompress::RawInflate, Time::HiRes,
  Unicode::Normalize, and Encode.
