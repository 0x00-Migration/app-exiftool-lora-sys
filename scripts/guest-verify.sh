#!/bin/sh
# Print the fixture photos' tags from inside the guest, for E2E evidence.
set -eu

P=/home/tester/Pictures
RT=/home/tester/exiftool-pkg/web/runtime
ET="$RT/perl/bin/perl $RT/exiftool/exiftool"

for f in alpha beta gamma; do
  echo "== $f.jpg"
  $ET -G1 -s -DateTimeOriginal -OffsetTimeOriginal -GPSLatitude -GPSLongitude "$P/$f.jpg"
done
