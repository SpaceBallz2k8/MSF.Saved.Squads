# MSF Squad Builder

A Tampermonkey userscript that builds your **Saved Squads** on [marvelstrikeforce.com](https://marvelstrikeforce.com) for you. Give it a list of filters (origins, traits, teams) and it creates full squads from your roster, with optional power balancing.

<iframe width="560" height="315" src="https://www.youtube.com/embed/yVG4tiXHvz8?si=AaRobW-H0TkRSzh3" title="YouTube video player" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>

## What it does

- Builds squads from **origin**, **trait** or **team** filters, one filter per line.
- Works on whichever **Saved Squads tab** is open: Blitz, Raids, War, Crucible, Arena, Tower, Age of Fear, Battleworld.
- **Balance power** on: a snake draft, so every team gets a mix of strong and weak characters and team power is spread fairly evenly.
- **Balance power** off: the strongest characters are grouped together. Team 1 is the strongest, the last team the weakest.
- **Preview** shows how many teams each filter makes and their power range, without changing anything.
- Characters already used on that tab drop out of the picker, so nothing is used twice. Overlapping filters are handled in line order.
- Any characters left over (not enough for a full team) are the lowest power and are skipped.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) in your browser.
2. Tampermonkey dashboard > **Create a new script**, paste the contents of `msf-squad-builder.user.js`, and save. (Or drag the file onto the browser if Tampermonkey offers to install it.)
3. Go to **Player > Saved Squads** on marvelstrikeforce.com and refresh. The **Squad Builder** panel appears bottom-left. Click its header to open it.

## Use

1. Open **Saved Squads** and click the tab you want to build for (for example **Blitz**).
2. Type one filter per line in the box. Quick presets:
   - **Origins** fills in `Bio`, `Tech`, `Skill`, `Mutant`, `Mystic`.
   - **Whole roster** fills in `*`.
3. Set **Team size** (default 5) and tick or untick **Balance power**.
4. Press **Preview** and check the numbers in the log.
5. Press **Build**. The squads are created on the page but are **not saved yet**.
6. Press **Save**, then confirm the site's overwrite prompt.

**Stop** halts the run after the current team.

### Filter syntax

| Line | Meaning |
|---|---|
| `Bio` | Any origin or trait called Bio (origin is tried first). |
| `Avengers` | A trait or team from the site's own filter list. |
| `Mystic:origin` | Force the origin match. |
| `Avengers:traits` | Force the trait match. |
| `*` | Whole roster, no filter. |

Names must match what the site's search box offers. If a filter doesn't exist, or doesn't narrow the roster, the panel logs it and skips it.

### Options

| Option | Effect |
|---|---|
| Team size | Characters per squad. Default 5. Change it if a tab uses a different size. |
| Max/filter | Cap on teams per filter. `0` means no limit. |
| Balance power | On = snake draft, mixed teams. Off = strongest grouped together. |

## Important notes

- **Nothing is kept until you press Save.** Reloading the page discards the new squads.
- **Save overwrites** the in-game saved squads for that tab with whatever is on the web page. The site asks you to confirm. If you already have squads on that tab, they stay on the page when it loads, so check the list before saving.
- Each tab has a slot limit, shown as `N/78 SLOTS AVAILABLE` on the list. The script stops when slots run out.
- It only clicks around the page you are logged into, exactly as you would by hand. It does not talk to any server of its own.
- The site's markup may change. If something stops working, the selectors near the top of the script are the place to look.

## Tested and untested

Tested by hand on the **Blitz** tab with the five origins. Trait and team filters, and the other tabs, are untested. Run **Preview** first on a new tab or filter.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Every filter shows the same character count | The filter didn't apply. Fixed in 1.0.2 (the Clear Filters click was not registering). Make sure you are running the latest version of the script. |
| "Filter not found in the search list" | The name isn't offered by the site's search. Check spelling or use `Name:traits` / `Name:origin`. |
| "Create button not found" | Open one of the Saved Squads tabs first. |
| Panel missing | Refresh the page. It only shows on `/player/squads` pages. |
