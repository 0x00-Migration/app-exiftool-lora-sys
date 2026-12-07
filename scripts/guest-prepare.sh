#!/bin/sh
# Prepare the E2E fixture photos inside the guest (runs as root via acdev vm run).
# The test process runs on the host and cannot write the guest home, so this
# script owns fixture setup. Uses the runtime bundled in the installed package.
set -eu

P=/home/tester/Pictures
RT=/home/tester/exiftool-pkg/web/runtime
ET="$RT/perl/bin/perl $RT/exiftool/exiftool"

mkdir -p "$P"
rm -f "$P"/alpha.jpg "$P"/beta.jpg "$P"/gamma.jpg

# 1x1 baseline JPEG.
printf '%s' '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==' \
  | base64 -d > "$P/alpha.jpg"
cp "$P/alpha.jpg" "$P/beta.jpg"
cp "$P/alpha.jpg" "$P/gamma.jpg"

$ET -overwrite_original -DateTimeOriginal='2001:02:03 04:05:06' -OffsetTimeOriginal='+00:00' "$P/alpha.jpg"
$ET -overwrite_original -DateTimeOriginal='2002:03:04 05:06:07' "$P/beta.jpg"
$ET -overwrite_original -DateTimeOriginal='2003:04:05 06:07:08' \
  -GPSLatitude=37.8199 -GPSLatitudeRef=N -GPSLongitude=122.4783 -GPSLongitudeRef=W \
  "$P/gamma.jpg"

chown tester:tester "$P"/alpha.jpg "$P"/beta.jpg "$P"/gamma.jpg
