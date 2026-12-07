#!/usr/bin/env bash
set -euo pipefail

# Cursor expects JSON on successful permission hooks. A guard denial keeps exit 2.
bash "$(dirname "$0")/guard-escape-hatches.sh"
printf '%s\n' '{"permission":"allow"}'
