# Design notes

<<<<<<< HEAD
## Landing page: the game's opening (event day only)

The page is the start screen of the game, not a promo page. There is no registration on it; registration is a separate Google Form. Plain HTML, CSS and JavaScript, no libraries.

Flow: Press START -> takeover -> transmission -> mission map -> team login -> platform.

| Stage | What happens |
| --- | --- |
| 0. Press start | Lavender Utopia page with logo, event title and the blob. A pulsing Press start button (or Enter). |
| 1. The takeover | System integrity counts down 100 to 0, the page fades to dark, the title glitches, NULL types "This system is mine now." |
| 2. Transmission | NULL's message types out line by line. |
| 3. Mission map | A path with four nodes (the rounds). Round 1 is open, rounds 2 to 4 show locks. Hover or tap a node for details. |
| 4. Team access | Login panel: team name and the emailed password. Wrong passwords get a reply in NULL's voice and a short cooldown. |

Game feel: a permanent HUD (stage counter and name, objective line, health bar for system integrity, progress dots). Skip intro button jumps to the login. Controls: Enter, Space, arrow keys, mouse wheel, swipe, click anywhere or the Continue button. The first press finishes any animation, the next press moves on.

## Login

- The front end sends `POST /api/login` with `{ team, password }` and expects 200 on success, 401 on failure and 429 when rate limited.
- The real limits (attempt caps, cooldown, password hashing) live on the server. The cooldown on the page is only cosmetic.
- Demo mode (team `demo`, password `demo`) only works when the page is opened from a file or localhost. It never runs on a real host.
- After success the team is sent to `/platform/`.

## Look

Matches utopiageu.in: lavender `#f3d1ff`, near-black `#1a1a1a`, logo purple `#6306ad`. The dark takeover phase uses `#15111d` with a lighter purple `#b57bff`. Font is a placeholder (Outfit) until the club's font is confirmed; mono lines use JetBrains Mono.

## Event name

Not final. Set `EVENT_NAME` at the top of `landing/script.js` and change the `<title>` and hero text in `index.html` if needed.
=======
## Landing page: "The Takeover"

A normal club page gets hacked in front of the visitor. Plain HTML, CSS and JavaScript.

- Hero, pinned: a counter shows "System integrity 100%" and drops toward 000 as the visitor scrolls. The page glitches and red creeps in as NULL's first lines type out.
- Story: NULL's chat types out line by line on scroll.
- Rounds, pinned: four rounds crossfade with big outlined numbers 01 to 04 and a side progress line.
- Register: "Take it back" button linking to the Google Form.
- Proof, organisers and footer reused from utopiageu.in (stats strip, committee row, socials, copyright line).

Elements taken from the Utopia site: nav layout, hero with text logo and looping video, event-card style for the round cards, stats strip, footer.

## Look

Deep navy background, amber for user actions, red only for NULL. Final palette still to confirm against the club site.

## Usability

Skip button on the intro, intro plays only on a first visit, reduced-motion support, test on phones.

## Event name

Not final. Keep it in one variable plus the page title so renaming is a one-line change.
>>>>>>> 47240e7c54087b09e38efa384ee1a3b96f302c04
