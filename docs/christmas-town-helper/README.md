# Christmas Town Helper — iPad & PC

A player-run helper for [Torn Christmas Town](https://www.torn.com/christmas_town.php). Maintained by **Snowmanyayo [4465060]**. You make every move, collect the items and submit each answer.

[Install or update from GitHub](https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/christmas-town-helper.user.js) · [Update guide](UPDATES.md) · [MIT licence](LICENSE.txt)

## Install once per browser

1. Enable Tampermonkey and allow it to run on www.torn.com. The intended setups are Teak on iPad and Edge on PC.
2. Close other Christmas Town tabs. If you have a local copy of this edition, export settings and finds from Settings before changing the installation. Keep that backup private.
3. Open the install link above. If Tampermonkey shows the JavaScript as text, use its **Utilities → Install from URL** option where available. Enter the raw address from the update guide.
4. Accept an update to the existing **Christmas Town Helper — iPad & PC** entry. Keep only one copy enabled. The original **Christmas Town Helper +** is a separate entry. Disable it if you use this adaptation.
5. Reload Christmas Town. The toolbar shows the version. Check that automatic updates are enabled in your manager. Do this once in each browser where you use the script.

## Controls

| Tool | How to use it |
| --- | --- |
| Nearby lists | Gifts and keys appear beside a separate chest list. The helper can read the map icons when replies are missing. The ≈ symbol marks a position inferred from a classic 30-pixel grid. A name alone means the position is unavailable. |
| Chest | Submit your own guess in Torn, then record the three digits and their colours here. Undo a mistaken entry. Choose New chest to start again. The model assumes different digits from 1 to 9. |
| Hangman | Enter a length, a phrase such as `4 3`, or a pattern such as `-ELL-` plus any missed letters. The suggestions use the local dictionary. |
| Word Fixer | Type scrambled letters. For example, `FLE` matches `ELF`. Both word panels have a Read game button which clears your manual input. |
| Guides | Open a snow globe walkthrough or follow a map link. Guide destinations can change. |
| Finds | Inspect recorded pickups and any cached estimates. Seeing an icon does not count as a pickup. |
| Settings | Change colours, enable the optional item alert, edit the dictionary, export a backup or see local diagnostics. Test sound first on iPad. |
| Larger map | Experimental. If shading overlaps the map try Extra mask removal. Turn off Larger map if the controls move out of alignment. |

The script also offers Garland hints, a Typocalypse word list and optional visual adjustments for Wreath, Snowball Shooter and Santa Claws. Some helpers need a recognised game reply. Game layouts can change.

## Access and privacy

The script runs only on the www.torn.com Christmas Town page. It uses `unsafeWindow` to observe selected game requests and replies. The helper does not require an API key or send telemetry. It uses Torn's local browser storage, which may also be readable by other code on that site. Accounts sharing a browser profile may share these saved values. Backups contain settings, finds and price data, excluding chest history. Guides open external pages when selected.

If automatic hints fail, open Settings and check the map and game reply counts. Try entering the letters in the toolbar. Include the version, device and browser in a report and redact personal information. Never attach a storage export to a public issue.

## Release history

**4.0.4** introduces the public GitHub update address, release checks and full attribution. It retains the v4.0.3 gameplay logic, script identity and storage keys. The release checks use simulated data. Actual game sessions, device-specific extension behaviour and a live manager upgrade remain unverified.

**4.0.3** added the map icon fallback, visible-board readers and manual Hangman and Word Fixer panels. **4.0.2** expanded the circular overlay controls.

## Original work

Adapted from [Christmas Town Helper + v3.1.9](https://greasyfork.org/en/scripts/559603-christmas-town-helper) by Hardy [2131687], zstorm [2268511] and St_Evil [295065]. Original word list, visual identifiers and guide references retained. This is an independent adaptation under the [MIT licence](LICENSE.txt).
