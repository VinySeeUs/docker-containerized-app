#!/usr/bin/env bash
# Creates .env with random passwords. Never overwrites an existing one.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -e .env ] && { echo ".env already exists; nothing changed"; exit 0; }
random() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
umask 077
sed -e "s/change-me-owner/$(random)/" -e "s/change-me-app/$(random)/" .env.example > .env
echo ".env created with random passwords"
