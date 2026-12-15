#!/bin/sh
# Run from the repository root with Deno 2.
set -eu
tmp=$(mktemp -d)
trap 'rm -f "$tmp/bundle.js"; rmdir "$tmp"' EXIT
deno check supabase/functions/discovery/index.ts
deno bundle --platform deno --no-remote supabase/functions/discovery/index.ts -o "$tmp/bundle.js"
{
 echo '// @ts-nocheck'
 echo '// YOIN discovery — generated JavaScript for the Supabase Dashboard index.ts editor.'
 cat "$tmp/bundle.js"
 echo '// End of YOIN discovery'
} >supabase/dashboard/discovery/index.ts
