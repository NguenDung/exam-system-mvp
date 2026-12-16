#!/bin/sh
set -e

# Ensure bind-mounted log and upload directories exist and are writable by appuser
# on all host operating systems (Windows, macOS, Linux, WSL2).
mkdir -p /app/logs /app/uploads/media /app/uploads/class_files
chown -R appuser:appgroup /app/logs /app/uploads 2>/dev/null || true

exec su-exec appuser:appgroup "$@"
