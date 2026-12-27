#!/usr/bin/env bash
# Prints whether main now holds another version of these paths. The run of that newer commit
# publishes them, so an older run that ends later, or is started again, must not replace them.
set -euo pipefail
git fetch --quiet --depth=1 origin main
status=0
git diff --quiet HEAD FETCH_HEAD -- "$@" || status=$?
case $status in
  0) echo false ;;
  1) echo true ;;
  *) exit "$status" ;;
esac
