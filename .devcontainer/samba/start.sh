#!/bin/sh
# The shares live on the service's tmpfs, so they are made at each start.
set -eu
mkdir -p /shares/signed /shares/encrypted
chown office-test:office-test /shares/signed /shares/encrypted
exec smbd --foreground --debug-stdout --no-process-group
