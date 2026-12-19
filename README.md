# Bubble prototype

A purple, mobile-first design study for a signed-in member of two private bubbles: **Juniper Row**, a neighborhood, and **Sunday Table**, a friend circle. All people, places, gatherings, and posts are fictional.

![Bubble design studio showing the signed-in neighborhood room](preview.png)

**Preview:** open `index.html` in a browser. No installation, account, network access, or server is needed. Use the screen index or tap the controls inside the artboard. Changes stay in the current page; reload to reset the demo.

**Figma:** drag the SVGs in `frames/` onto a Figma design canvas. Each is a 390 × 808 standalone artboard with editable text, vector illustrations, and named groups. They are default-state design templates, not a native `.fig` file; interaction wiring lives in the browser walkthrough.

| Screen | Member experience |
| --- | --- |
| 01 · Room home | Answer a prompt, react to a neighbor, open replies, or see the next meetup. |
| 02 · Share a little | Post a personal update or recommend a place to the current room. |
| 03 · Neighborhood recs | Browse finds, save a favorite, or add your own. |
| 04 · Room plans | Find the recurring gathering and the room’s topic club. |
| 05 · Weekly gathering | See where to meet, who's hosting, and change your attendance. |
| 06 · Club corner | See the current book or film and vote on the next pick. |
| 07 · My bubbles | Switch audiences without mixing posts, saves, votes, or attendance. |
| 08 · Around a post | Read and add replies to the latest update. |

`frames.js` defines the demo content and artboards shared by both formats. After editing a template, run `node frames.js` to refresh the importable SVGs. `studio.js` handles the local interactions; `studio.css` styles the surrounding design viewer.
