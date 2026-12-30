#!/bin/sh
# Tools for automated sessions, beyond git and Node: the real Obsidian and a virtual screen, so
# that a change can be tried and photographed in the app (see scripts/obsidian/run.mjs).
# Runs once, as root, on Debian (amd64), when the session image is built.
set -eu

# To update: take the version and the .deb file's sha256 from
# https://github.com/obsidianmd/obsidian-releases/releases
OBSIDIAN_VERSION=1.16.2
OBSIDIAN_SHA256=e9423adc37eda5fd60abb335a4c3b5e008c204ec90dfb59b7ab68dc557bcaeaf

deb=/tmp/obsidian.deb
apt-get update
curl -fsSL -o "$deb" \
  "https://github.com/obsidianmd/obsidian-releases/releases/download/v${OBSIDIAN_VERSION}/obsidian_${OBSIDIAN_VERSION}_amd64.deb"
echo "${OBSIDIAN_SHA256}  ${deb}" | sha256sum -c -
apt-get install -y --no-install-recommends \
  "$deb" xvfb libgbm1 libasound2t64 fonts-inter fonts-dejavu-core fonts-noto-color-emoji
rm -rf "$deb" /var/lib/apt/lists/*

ln -sf /opt/Obsidian/obsidian /usr/local/bin/obsidian
test -x /usr/local/bin/obsidian
command -v Xvfb
