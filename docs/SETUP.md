# Setup (from a fresh copy)

Needs Node 20 or newer (`node -v`).

    cd platform
    npm install
    npm test                  # expect: pass 13, fail 0

    # one time: create .env with random secrets
    printf 'PORT=3000\nADMIN_PASSWORD=%s\nFLAG_SECRET=%s\n' "$(openssl rand -hex 8)" "$(openssl rand -hex 16)" > .env
    # NEVER change FLAG_SECRET after the event starts: every flag would change.

    # teams (from the Google Form CSV; use --team-col/--email-col/--members-col if headers differ)
    node scripts/import-teams.js responses.csv      # writes data/event.db and credentials.csv
    node scripts/seed-challenges.js                 # 4 challenges, placeholder 100 points each

    npm start                                       # prints the URLs teams open

## Start the event (organiser)

    curl -X POST http://localhost:3000/api/admin/go -H "x-admin-key: <ADMIN_PASSWORD from .env>"

## Useful

    node --env-file=.env scripts/show-flags.js "Team Name"     # a team's correct flags (private!)
    node --env-file=.env scripts/show-flags.js --all           # CSV of all flags
    node scripts/ollama-bench.js <model> --concurrency 10      # speed test for a local Ollama model
    curl localhost:3000/ping                                   # network check from any device

## Before the real event
Delete the fake test data: `rm platform/data/event.db* platform/credentials.csv`, then import the real teams.
