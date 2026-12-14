#!/usr/bin/env bash
set -euo pipefail
# Always use the same dedicated CA, even in a new terminal.
export CAROOT="$HOME/.pg-manager-dev-ca"
umask 077
mkdir -p "$CAROOT"
chmod 700 "$CAROOT"
if [[ ! -f "$CAROOT/rootCA.pem" || ! -f "$CAROOT/rootCA-key.pem" ]]; then
    echo "Dedicated CA missing or incomplete. Do not silently replace it." >&2
    echo 'If both root CA files are absent, explicitly initialize with: CAROOT="$HOME/.pg-manager-dev-ca" mkcert -install' >&2
    echo 'If only one file is missing, recover the existing CA pair or deliberately create a new development CA and reinstall its public certificate.' >&2
    exit 1
fi
IP="$(ipconfig getifaddr en0 || true)"
[[ -n "$IP" ]] || { echo 'No Wi-Fi IPv4 address on en0.' >&2; exit 1; }
mkcert -cert-file "$CAROOT/lan.pem" -key-file "$CAROOT/lan-key.pem" "$IP" localhost 127.0.0.1
openssl verify -CAfile "$CAROOT/rootCA.pem" "$CAROOT/lan.pem"
# Public certificate only. Keep both private keys in CAROOT.
openssl x509 -in "$CAROOT/rootCA.pem" -outform DER -out "$HOME/Desktop/PG-Owner-Local-CA.crt"
openssl x509 -in "$CAROOT/rootCA.pem" -noout -fingerprint -sha256
printf '\nTrusted CA to install on Android: %s\n' "$HOME/Desktop/PG-Owner-Local-CA.crt"
printf 'Current LAN IP: %s\n' "$IP"
printf 'Start the HTTPS helper after the chosen Laravel server is running.\n'
