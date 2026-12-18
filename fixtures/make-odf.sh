#!/bin/sh
# Writes fixture.odt/.ods/.odp from the OOXML fixtures with x2t from an image.
# The OOXML and PDF fixtures come from Euro-Office/DocumentServer e2e/frontend/fixtures.
# Usage: fixtures/make-odf.sh ghcr.io/euro-office/documentserver:nightly
set -eu
cd "$(dirname "$0")"
docker run --rm -v "$PWD":/f --entrypoint sh "$1" -c '
  bin=$(ls -d /var/www/*/documentserver/server/FileConverter)/bin
  export LD_LIBRARY_PATH=$bin:$bin/../lib
  mkdir /tmp/w
  for p in docx:odt xlsx:ods pptx:odp; do
    cp /f/fixture.${p%%:*} /tmp/w/
    $bin/x2t /tmp/w/fixture.${p%%:*} /tmp/w/fixture.${p##*:}
  done
  cp /tmp/w/fixture.od? /f/'
