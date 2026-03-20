#!/usr/bin/env bash
set -e
node build.js
rm -f discogs-stream-finder.zip
zip -r discogs-stream-finder.zip \
  manifest.json dist/ popup/ icons/ oauth-callback.html \
  --exclude "*.test.js"
echo "Packaged -> discogs-stream-finder.zip"
