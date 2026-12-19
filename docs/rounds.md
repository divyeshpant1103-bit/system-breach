# The four rounds

| Round | Time | How it works | Story beat |
| --- | --- | --- | --- |
| 1. QR maze | 15 min | Several QR codes around the venue. A riddle points to the right one; the others are AI traps. | Teams find the access point NULL left open. |
| 2. AI phishing emails | 20 min | Find the one human-written email among AI-written ones, using planted factual clues. That email holds the admin profile. | The human email points to the insider and the admin's details. |
| 3. Password cracking | 20 min | Guess the AI admin's password from a made-up profile. Rapid guessing is limited. | Teams open NULL's admin account. |
| 4. AI guard | 25 min | Talk a chatbot into revealing the final flag, helped by a secret word from the admin account. A backup hint appears after 10 minutes. | NULL's last firewall; the final flag names the insider. |

## Rules that keep the rounds fair

- Give each team its own version: QR codes tied to the team ID or staggered starts, plus a separate admin profile and password.
- Phishing clues must be factual (a date or name that conflicts with the planted facts). Test that exactly one email qualifies.
- Cap password attempts per team and add a short cooldown.
- Keep the final flag on the server and release it only when the server sees the secret word. Never put the flag in the chatbot's prompt.
- Set a message limit per team and a spending cap on the AI API key.
- Prepare an offline fallback in case Wi-Fi or the API fails.

## Flow

Login, story screen, intro and rules, rounds 1 to 4 in order, final flag, leaderboard. Each team has its own clock and moves on as soon as it clears a round. The server alone decides whether a flag is right and whether the next round opens.
