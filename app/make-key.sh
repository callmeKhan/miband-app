#!/bin/sh
set -eu
umask 077
mkdir -p sign
if test -e sign/private.pem || test -e sign/certificate.pem; then
  echo "Existing signing material found. No changes." >&2
  exit 1
fi
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 3650 -subj '/CN=TurnBand Local Test/O=TurnBand' -keyout sign/private.pem -out sign/certificate.pem
