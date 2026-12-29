#!/bin/bash
# Đóng gói thành phone-clip.vsix
set -e
cd "$(dirname "$0")"
npx --yes @vscode/vsce@4.1.1 package --out phone-clip.vsix --allow-missing-repository --skip-license --no-dependencies
