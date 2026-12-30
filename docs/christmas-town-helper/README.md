# Christmas Town Helper — iPad & PC

A player-run helper for [Torn Christmas Town](https://www.torn.com/christmas_town.php). Maintained by **Snowmanyayo [4465060]**. You make every move, collect the items and submit each answer.

[Install or update from GitHub](https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/christmas-town-helper.user.js) · [Update guide](UPDATES.md) · [MIT licence](LICENSE.txt)

## Install once per browser

1. Enable Tampermonkey and allow it to run on www.torn.com. The intended setups are Teak on iPad and Edge on PC.
2. If you see finds in an existing tab, use **Finds → Export backup** before closing or reloading it. Keep the backup private. Close extra Christmas Town tabs after backing up.
3. Open the install link above. If Tampermonkey shows the JavaScript as text, use its **Utilities → Install from URL** option where available. Enter the raw address from the update guide.
4. Accept an update to the existing **Christmas Town Helper — iPad & PC** entry. Keep only one copy enabled. The original **Christmas Town Helper +** is a separate entry. Disable it if you use this adaptation.
5. Reload Christmas Town. Look for the version on the toolbar or in **Settings → Status**. Check that automatic updates are enabled in your manager. Do this once in each browser where you use the script.

## Controls

The toolbar keeps the controls on one row. On a very narrow screen, swipe across the icons to reach the last one. The arrow hides or shows the two nearby lists. Urgent notices and game hints remain visible.

| Tool | How to use it |
| --- | --- |
| Nearby lists | Gifts and keys appear beside a separate chest list. The helper can read the map icons when replies are missing. The ≈ symbol marks a position inferred from a classic 30-pixel grid. A name alone means the position is unavailable. |
| Nearby NPC alerts | Read the brief alert and the current list below the toolbar. Red warnings come first. Change the distance or turn on NPC sounds in Settings. |
| 🗃️ Chest | Enter the digits in Torn. Check the helper’s recorded colours afterwards. If a result is missing, fill it in and tap **Check result**. **Undo** lets you correct a row. **New chest** clears the chest history. |
| Garland Assembly | Tap the yellow squares on Torn’s own board. The number shows how many clockwise taps remain. |
| 🪢 Hangman | Enter a length, a phrase such as `4 3`, or a pattern such as `-ELL-` plus any missed letters. The suggestions use the local dictionary. A single row checks phrases with or without a box for the space. For example, `-A-----A--` can be **CANDY CANE** with the space in box 6. Enter `5 4` to require those two word lengths. |
| 🔤 Word Fixer | Type scrambled letters. For example, `FLE` matches `ELF`. Both word panels have a Read game button which clears your manual input. |
| 📖 Guides | Open a snow globe walkthrough or follow a map link. Guide destinations can change. |
| 📦 Finds | The badge counts items. Open the table for the exact count, save status and latest pickup. Expand **Pickup details** for reply counts. Use **Add missed find** to enter an unrecorded item. |
| ⚙️ Settings | Change colours, enable the optional item alert, edit the dictionary, export a backup or see local diagnostics. Test sound first on iPad. |
| 🏞️ Larger map | Experimental. If shading overlaps the map try Extra mask removal. Turn off Larger map if the controls move out of alignment. |

The script also offers a Typocalypse word list and optional visual adjustments for Wreath, Snowball Shooter and Santa Claws. Some helpers need a recognised game reply. Game layouts can change.

## Chest highlights

A pulsing turquoise ring marks all recognised **combination chests** and **gold, silver or bronze chests** for which a matching key is detected. The list shows **Code** or **Key held** respectively. Other chests keep their normal ring. See [the key and chest guide](https://wiki.torn.com/wiki/Christmas_Town#Chests).

Open **Settings** and look for **Keys detected** to check what the helper can see. The helper uses game inventory replies or the on-screen inventory strip. Seeing a key on the map or in saved Finds never counts as holding it. If the game gives no usable inventory, the helper waits for confirmation. After using a key, a fresh inventory may be needed to confirm what remains. One key can mark several chests of its type.

The pulse starts on and respects the individual chest highlight switches. Disable **Pulse combination chests and chests with a matching key** to keep the usual rings. With Reduce Motion, eligible chests have a steady double ring. The helper never opens a chest for you.

## Gingerbread Men on iPad

Start a one-finger drag inside the game board and slide left or right. To scroll the page, start outside the game. **Keep Gingerbread drags on the board** is on by default. It stops the page taking over a drag on recognised layouts and lets the game handle the movement.

If the page stays still but a desktop layout ignores the drag, turn on **Settings → Mirror finger movement to desktop basket controls**. This optional switch starts off. It passes each real one-finger movement inside Gingerbread to the desktop mouse control at the same position. You steer the basket yourself. The helper never aims at the falling pieces, clicks or submits a score.

## Nearby NPC alerts

An alert appears for about five seconds when a supported character comes into range. It lets taps pass through to the game. The toolbar keeps the current list as you move. The map rings match the alert colours. An unidentified marker stays amber. A ring alone does not establish that you can interact. The helper never moves your character or starts a conversation.

| Signal | Advice |
| --- | --- |
| **Avoid** in red | Keep clear of the roaming Grinch and recognised police officers. |
| **Approach** in green | Visit Santa for a daily present if available. Speak to Twinkle Toes for the quest when the helper can identify Police Navidad. |
| **Caution** in amber | Inspect the game prompt for an unfamiliar interactive NPC. A different shade of orange is insufficient to identify Santa. |

Santa’s standard orange map icon now appears green. The helper uses the original artwork to recognise him and tints supported single-colour character icons to match the ring. If Torn displays its no-more-presents message, the helper suppresses the gift reminder for the rest of that game day in this tab. **Santa stays green even after a visit.** Green indicates a friendly character and makes no promise of a gift.

A Grinch or police label takes priority over Santa’s colour. A recognised Grinch colour without a name produces a red **Possible Grinch** warning, including a close match to the dark teal marker on Torzen Chests. Colour matches can be wrong on custom maps. Other unidentified markers stay amber.

Open **Settings → NPC alert range** to choose 3, 5 or 7 squares in each direction, or all visible NPCs. The default is 5. A character 2 squares east and 1 north appears as **2 east, 1 north**. These are relative offsets. Walls and other obstacles may block a direct path. An ≈ marks a position inferred from a classic 30-pixel map. If either position is unavailable, the helper uses visible markers and says **In view**.

**Nearby NPC alerts** starts on. **NPC alert sound** starts off and is separate from the item sound. When enabled, a lower tone indicates danger. If there is no sound on iPad, tap **Test / enable sound**. Movement within range updates the list without repeatedly sounding. A short cooldown limits repeated alerts when a marker disappears and returns.

The helper reads the visible map, including character names, artwork labels and interaction controls, and can use matching details from map replies. It skips explicitly disabled markers. Some maps do not identify the character or say whether a conversation is possible. Names and artwork can be reused on custom maps. Confirm the character and interaction in Torn, particularly before stepping near an unfamiliar NPC. If an NPC is missed, Settings shows how many NPC markers and alerts the helper saw at the last check.

The [Torn Christmas Town wiki](https://wiki.torn.com/wiki/Christmas_Town) describes Santa and the roaming Grinch. The [Police Navidad quick guide](https://www.torn.com/forums.php?a=0&b=0&f=61&p=threads&t=16311819) and [Twinkle walkthrough](https://www.torn.com/forums.php?a=0&b=0&f=61&p=threads&t=16526651) cover the officers and the quest character.

## Garland Assembly

Start the game as usual. **Settings → Garland Assembly highlights** is enabled by default. If you turned the previous Garland hints off, turn this setting back on.

- **Yellow square with 1, 2 or 3** means that many clockwise taps are needed. The original tile stays visible and tappable.
- **No yellow** means leave that square alone once the helper has found a solution. A highlight clears at the right angle and can reappear if you turn the tile too far.
- The helper can read the visible pieces and end markers on supported 5 × 5 boards, even when it misses the game reply. When it has a valid reply but cannot match the board layout, it shows a small 5 × 5 guide above the game. Follow its numbered positions on the actual board.
- Where the rotation is unavailable but the square can be identified, the helper estimates the remaining turns from taps and labels the estimate. If the layout is unsupported or the puzzle cannot be solved reliably, continue manually.

You rotate the pieces and finish the game yourself. No moves are sent by the helper.

## Combination chests

The helper assumes three different digits from 1 to 9 and four attempts. It never turns the dials or presses Unlock. Tap either suggestion to copy the digits into the helper only.

- **Possible code** fits every saved result, including the green positions. **Only code** means just one matches. **Final guess** means there is one try left and more than one possible answer.
- **Clue only** tests other digits and uses one attempt. It cannot open the chest on that attempt. It can narrow down the choice for your next guess. The helper hides this option on the last turn.
- **Fixed** shows what every remaining code has in common. A dash marks an unknown digit.

When a supported game reply gives an unambiguous result for the next turn, the helper records it once. If the visible attempt counter runs ahead of the saved results, advice pauses. Enter missing turns in order. The helper can prefill digits and colours from supported layouts when just one result is missing. Check them against the game before saving, especially if the dials have moved. **Read chest** scans again. Use **Manual mode** to stop automatic reading and record the results yourself. Tap **Read game again** to resume. Keep a single Christmas Town tab open.

For example, two results of red, green, red for `159` and `856` leave 12 possible codes with 5 in the middle. `253` is one possible answer. `234` is a clue. With two tries left, using that clue and then a compatible final guess covers 11 of the 12 possible codes under this model. Using `253` first covers 7. A win is never guaranteed.

## Checking Finds on iPad and PC

1. Keep Christmas Town in the foreground. Collect an item. The **Finds** button shows the total quantity recorded, including items added by hand. An icon on the map is only a nearby item.
2. Open **Finds**. The last addition in this tab is labelled **Game reply**, **On screen** or **Added by hand**. **Saved in this browser** means at least one copy passed a read-back check. Wait for the check to finish before reloading.
3. If the count stays unchanged, check the prize was an item. The helper reads supported item awards from game replies and can also recognise new pickup messages with an item image or item details, supported prize cards and some text-only confirmations. For example, a status line saying “You found a Candy Cane!” can be recorded by name even if the helper missed the game reply. A name without an item number can have an unknown price. It skips map reloads, inventory and unconfirmed messages. Some layouts may give too little information. Choose **Add missed find**, enter the item name and quantity, then tap **Add to finds** once.
4. If **Session only** appears, tap **Export backup** before closing or reloading. Use **Recheck storage** to retry. Restore a private JSON backup through **Settings → Backup and transfer**. Import replaces the helper settings, recorded finds and cached prices in that browser.
5. Check the count again after reloading. Teak and Edge keep separate records. Export before clearing website data or changing browsers. A browser that clears all site data can remove both copies.

## Access and privacy

The script runs only on the www.torn.com Christmas Town page. It uses `unsafeWindow` to observe selected game requests and replies. The helper does not require an API key or send telemetry. It keeps finds in Torn site storage using localStorage and, where available, a second copy in IndexedDB. Other code on that site may be able to read these records. Accounts sharing a browser profile may share these saved values. Backups contain settings, finds and price data, excluding chest history. Guides open external pages when selected.

If automatic hints fail, open Settings and check the map and game reply counts. Try entering the letters in the toolbar. Include the version, device and browser in a report and redact personal information. Never attach a storage export to a public issue.

## Release history

**4.0.11** keeps Santa green after a visit, recognises his standard icon without a name and separates marker colours from reminders. It also checks additional NPC name fields and labels possible Grinch sightings.

**4.0.10** adds an icon toolbar, brighter Finds rows, matching NPC ring colours, chest pulses and a Gingerbread drag setting. Hangman checks possible hidden spaces in single rows. The storage keys and update addresses are unchanged.

**4.0.9** adds NPC alerts, relative directions and a separate optional sound. The helper prioritises hazards and checks for inactive markers. Tests used simulated maps and game replies. Live Teak and Edge sessions remain unverified.

**4.0.8** also reads supported text-only item confirmations in the game status area. The simulated tests check the table immediately after a pickup with no game reply or image, reload it, and check for duplicates when a reply arrives. Ambiguous messages may still need **Add missed find**.

**4.0.7** checks saved totals, restores the newer available copy, and reads new pickups on supported screens if a game reply is missed. The table shows the latest addition and allows manual entry. Existing v4 data and the earlier numeric counts can still load. Tests use simulated replies, page elements and storage failures. Live Teak and Edge sessions remain unverified.

**4.0.6** adds yellow, numbered Garland Assembly squares, a visible-board reader and a fallback guide. The countdown follows the displayed rotation on supported boards. Tested with simulated game boards and replies. A signed-in Torn session on Teak or Edge has not been tested.

**4.0.5** separates possible chest answers from clue-only tests, detects missing turns on supported layouts and records validated game replies. Manual mode and Undo remain available. Tested with simulated replies, a visible-board fixture and all 504 model codes. Live Teak and Edge sessions remain unverified.

**4.0.4** introduces the public GitHub update address, release checks and full attribution. It retains the v4.0.3 gameplay logic, script identity and storage keys. The release checks use simulated data. Actual game sessions, device-specific extension behaviour and a live manager upgrade remain unverified.

**4.0.3** added the map icon fallback, visible-board readers and manual Hangman and Word Fixer panels. **4.0.2** expanded the circular overlay controls.

## Original work

Adapted from [Christmas Town Helper + v3.1.9](https://greasyfork.org/en/scripts/559603-christmas-town-helper) by Hardy [2131687], zstorm [2268511] and St_Evil [295065]. Original word list, visual identifiers and guide references retained. This is an independent adaptation under the [MIT licence](LICENSE.txt).
