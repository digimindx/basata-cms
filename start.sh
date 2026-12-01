#!/bin/sh
# Start Basata. Environment: PORT (3000), HOST (127.0.0.1), TRUST_PROXY (1 behind Nginx), BASATA_SITE_URL (https://example.com).
cd "$(dirname "$0")" && exec node server/index.js
