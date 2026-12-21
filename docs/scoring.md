# Timers, scoring and leaderboard

## Timers

- A round's clock starts when that team opens the round. The server stores the start time in a `round_starts` record (team, challenge, start time) and enforces the deadline.
- One fixed end time applies to the whole event. Teams that have not finished by then are ranked on the rounds they completed.

## Scoring

- A team's score is the points from the rounds it cleared, minus hint costs and wrong-attempt penalties.
- The first 3 wrong attempts in a round are free. From the 4th, each wrong attempt costs 5 points. These numbers are a starting point until round points are set.
- A round's score cannot drop below 0.
- In the AI guard round, only wrong flag submissions count as attempts, not chat messages.
- A short cooldown (for example 30 seconds after the 3rd wrong attempt) keeps brute-force guessing slow.

## Leaderboard

- Rank by score, then rounds cleared, then lowest total time since the team opened round 1.
- The projector page polls a public endpoint every 5 to 10 seconds and shows rank, team name, rounds cleared and score only.
- Flags, attempts and hint use stay on the organiser view behind the admin page.
- Teams that finish early are marked with their finish time.
- Open decision: freeze the public board for the last 15 minutes, or keep it live.

## Database tables

| Table | Stores |
| --- | --- |
| teams | name, password hash, level, score |
| challenges | level, story, points, flag hash |
| submissions | team, challenge, result, time |
| hints | challenge, text, cost |
| hint_uses | team, hint, time |
| round_starts | team, challenge, start time |
