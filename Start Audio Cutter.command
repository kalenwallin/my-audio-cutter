#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH"
if ! curl -fsS http://127.0.0.1:3017/ | grep -q 'My Audio Cutter'; then
  [[ -f dist/server/server.mjs ]] || npm run build || exit 1
  node server.mjs &
  server=$!
  sleep 1
fi
open http://127.0.0.1:3017/
if [[ -n "$server" ]]; then wait "$server"; fi
