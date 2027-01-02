#!/bin/sh
set -eu
: "${TURN_SHARED_SECRET:?TURN_SHARED_SECRET required}"
: "${TURN_PUBLIC_IP:?TURN_PUBLIC_IP required}"
case "$TURN_SHARED_SECRET" in *[!a-zA-Z0-9_-]*) echo 'Use a base64url or hexadecimal TURN secret' >&2; exit 1;; esac
case "$TURN_PUBLIC_IP" in *[!0-9.]*|'') echo 'TURN_PUBLIC_IP must be an IPv4 address' >&2; exit 1;; esac
case "${TURN_REALM:-voice.example.com}" in *[!a-zA-Z0-9.-]*) exit 1;; esac
umask 077
cat > /tmp/voice-turn.conf <<EOF
listening-port=3478
listening-ip=0.0.0.0
external-ip=$TURN_PUBLIC_IP
realm=${TURN_REALM:-voice.example.com}
fingerprint
use-auth-secret
static-auth-secret=$TURN_SHARED_SECRET
min-port=49160
max-port=49200
no-cli
no-multicast-peers
no-tcp-relay
user-quota=8
total-quota=300
max-bps=128000
stale-nonce=600
pidfile=/tmp/turn.pid
log-file=stdout
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=::1
denied-peer-ip=fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff
EOF
if [ "${TURN_TLS:-0}" = "1" ]; then
  test -r /certs/fullchain.pem && test -r /certs/privkey.pem
  printf '%s\n' 'tls-listening-port=5349' 'cert=/certs/fullchain.pem' 'pkey=/certs/privkey.pem' 'no-dtls' >> /tmp/voice-turn.conf
else
  printf '%s\n' 'no-tls' 'no-dtls' >> /tmp/voice-turn.conf
fi
exec turnserver -c /tmp/voice-turn.conf
