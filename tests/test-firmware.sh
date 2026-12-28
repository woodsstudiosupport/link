#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp)
trap 'rm -f "$out"' EXIT
g++ -std=c++17 -Wall -Wextra -Werror -Itests -Ifirmware/libraries/LinkCore/src tests/firmware.cpp firmware/libraries/LinkCore/src/LinkCore.cpp -o "$out"
"$out"
