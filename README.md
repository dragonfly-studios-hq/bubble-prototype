# Bubble

A working, mobile-friendly social website demo. Walk through a fictional week in San Francisco as **Utkarsh Roy**, across six private circles. Browse feeds, join threads, post an activity, RSVP, vote, look at profiles, or start a new bubble. There is no signup, backend, API key, or external runtime dependency.

![Bubble home, showing Utkarsh’s six circles](preview.png)

## Host it and share the link

1. From this directory run `python3 tools/package-site.py`. It produces **`dist/site/`** and **`dist/bubble-demo.zip`**. The ZIP has `index.html` at its root.
2. Drag **`dist/site/`** onto [Netlify Drop](https://app.netlify.com/drop), or upload its contents to your static host. Only publish that folder, not the repository. No server functions, build step on the host, redirects, or environment variables are needed.
3. Share the HTTPS address from your host. To share a particular seeded thread, profile, or plan, open it and copy the address bar. Routes starting with `#/` work on refresh, including on hosts that serve the site in a subdirectory.

**Preview locally** (from the repository root):

```sh
python3 tools/package-site.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/site
```

Open <http://localhost:8000/>. Stop the preview with Ctrl+C. The localhost address is only for your own machine.

## A five-minute walkthrough

| Stop | What to try |
|---|---|
| Landers St · neighborhood | Open **Join the Friday stoop** on Home. RSVP, vote on dinner, and switch weeks to see how each gathering has its own guest list. Check the bubble details for members and past plans. |
| SF Fam · friends in SF | Ask Nina about the missed Sausalito ferry, or compare notes in Maria’s movie thread. Open Maria’s profile and tap the Venn diagram to see her shared bubbles with Utkarsh. |
| Undergrad bubs · college friends | Vote for a reunion weekend in **Roommates, reunited**, then read the debate about Dad’s Codenames clue. |
| Run club · running buddies | Congratulate Alyssa on her first nonstop 5K, check the hand-drawn route, and join the Saturday run. |
| GTA online · gaming friends | Read about the kart race that ended on the podium a little early. Open **Friday in the lobby** and vote on the crew’s next race. |
| Cooking club · recipe exchange | Use **Inside the recipe thread** on Home. Read Nina’s scallion pancake recipe and her fix for dough that springs back. Reply, then post a **Made** activity of your own. |

Feeds are chronological. Alongside text and captioned photos/videos, the activity composer offers **Ate, Watched, Bought, Went, Made, Read, Played, Listened, Tried, Working on, Spotted, and Celebrated**. “Just sharing” is the default. Open **Recommendations** next to **Plans** to see that bubble’s activity posts with an explicit verdict, newest first. Select an entry to open its original conversation.

**Utkarsh’s profile** includes an editable portrait, bio and interests, mock account details, and bubbles ranked by interaction. Other profiles disclose the names of shared bubbles only. Real-life relationship labels are self-described, not inferred. Utkarsh administers Landers St and can add/remove demo members, transfer admin when leaving, or end the bubble with confirmation.

## What this demo shares, and what it doesn’t

Everyone who opens the hosted site starts as Utkarsh with the same seeded week (**June 10, 2026**, plans in Pacific time). Edits, replies, votes, memberships, and uploaded media persist in that browser using IndexedDB. They are **not** sent to other visitors. Local-only posts and plans will not resolve for someone else. Use **Home → Reset my demo** to restore the seed data for another presentation.

“Private” describes the product experience, not access control on the hosted mock data. All bundled fixtures are public to anyone with the site URL. Use only demo content; this is not a service for storing real private conversations. External map and linked-picture URLs open only when selected.

## Design and development

Edit `demo.js` for fixtures and templates, `bubble.js` for interactions and navigation, and `bubble.css` for styling. `store.js` handles browser persistence. Art and media are bundled under `assets/`.

`node tools/smoke.cjs` exercises the walkthrough over local HTTP at a non-root path. After packaging, use `BUBBLE_SITE_DIR="$PWD/dist/site" node tools/smoke.cjs` to exercise the exact deployable folder. `node tools/export.cjs` regenerates the preview and editable SVG artboards in `frames/` for import into Figma. These development tools use Node.js and an isolated Google Chrome profile; set `CHROME_BIN` if Chrome isn’t installed in the usual macOS location.
