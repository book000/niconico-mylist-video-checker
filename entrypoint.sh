#!/bin/sh

while :
do
  node dist/main.js || true

  echo "Waiting..."

  # wait 10 minutes
  sleep 600
done