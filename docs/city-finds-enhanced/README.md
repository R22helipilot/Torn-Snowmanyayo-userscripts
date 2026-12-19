# Torn - City Finds Enhanced

**Version 1.3.2 | Snowmanyayo [4465060] | MIT licence**

City Finds Enhanced makes recognised items on Torn's loaded City Map easier to see, with clear highlights, numbered rings, an item list and manual Locate controls. The optional API section provides a compact summary of recent pickups and current price estimates.

The repository contains the exact v1.3.2 source confirmed working by the user in their iPad/Tampermonkey setup. This GitHub setup does not alter the script's behaviour, fonts, layout, permissions or stored-setting identifiers.

## Files and updates

- [Complete userscript](../../city-finds-enhanced.user.js)
- [GitHub/Greasy Fork update setup](UPDATES.md)
- [Greasy Fork HTML description](GREASYFORK-DESCRIPTION.html)
- [MIT licence](LICENSE.txt)
- [Static release checker](../../tools/check-city-finds.py)
- [GitHub validation workflow](../../.github/workflows/city-finds-check.yml)

The source uses one stable filename rather than a new filename for each version. The update guide explains the remaining Greasy Fork account setup and future releases. Repository preparation alone does not enable the listing's sync setting.

## Installation and normal use

Use the script's existing Greasy Fork listing for installation and updates through a compatible userscript manager. Keep only one copy enabled. Allow access to Torn's City and Preferences pages, then reload **City -> Map**.

The panel starts automatically when the loaded map is visible; it does not depend on Torn's map-options toggle. No API key is needed for highlighting. Collect every item manually by clicking or tapping it in Torn.

**Highlight all** switches item emphasis on or off. **Show list / Hide list** changes the list display. **Locate** selects an item and centres or zooms the map when usable coordinates are available, with a visible-pin fallback where possible. **Scan now** rereads the already-loaded map; it does not fetch a new map or refresh the page.

## Map status and countdown

**Map clear** means an available collection of map items has been checked empty. **Map not confirmed** and **Partial map view** mean the result cannot be treated as complete. An inaccessible map is not proof that there are no items.

A confirmed empty map shows the next normal daily spawn chance in hours and minutes. The countdown uses the device clock and targets **00:00 TCT (UTC)**. The progress bar shows elapsed time towards midnight, not the likelihood of finding an item. New finds are not guaranteed, and the script cannot change Awareness or create items. See Torn's [Awareness guide](https://wiki.torn.com/wiki/Awareness).

After the Torn day changes, reload the City Map manually to check for new items. The script never refreshes it automatically.

## Optional API summary

Open **Finds summary / prices (optional API)**. Choose either item prices only or the 30-day summary with prices. A Public key is sufficient for prices. For history, use a dedicated Custom key permitting `user:log` restricted to **City find**, plus `torn:logtypes` and `torn:items`. Full Access also permits history but grants more access than this script needs. Refer to Torn's [API settings](https://www.torn.com/api.html) and [API reference](https://www.torn.com/swagger.php).

**Save & load** saves the key locally and loads the requested data. On later visits, press **Load summary** or **Load prices**. The script does not automatically load API results at startup or after collection. Keep the City Map visible while loading.

**Clear summary** clears the loaded results and prices but keeps the key. **Forget key** removes the saved local key and clears those results without resetting colours. It does not revoke the key at Torn. **Cancel** stops the active request batch without deleting a saved key.

The collapsible **Recent finds - API summary** shows today, seven-day and thirty-day pickup counts, estimated value, the highest individually priced recognised find, the latest pickup and update time. The periods are Torn calendar days including the update day, not rolling hour windows. Counts represent pickup-log entries, not spawn dates.

Values use the loaded catalogue's current market estimates, not historical prices or money received from sales. Missing prices, unrecognised records and incomplete history are flagged. The script requests at most 20 pages of 100 logs per batch and avoids counting repeated records twice. Refresh the summary manually after collecting.

## Settings and optional tips

Open **Settings** on the map or the City Finds Enhanced card in **Torn -> Preferences**. Choose map-highlight, selected-item and status-accent colours. The Highlight all switch and Reset appearance button remain available. Resetting appearance does not remove a saved API key.

Recent finds remembers whether its heading is left open or closed. There are no seconds, animation, colourful-status or keep-expanded switches, and no routine diagnostic row in Settings. Genuine storage failures still show a warning.

**Tip author** opens [Snowmanyayo's Torn profile](https://www.torn.com/profiles.php?XID=4465060). A tip is optional and must be sent manually. It unlocks no features; the script does not transfer money or items.

## Privacy

The source includes no personal API key or account history. API requests go directly to Torn with the key in an authorisation header, not in a URL. No author-operated service, analytics or external code library is used.

Manager storage is preferred for a saved key. When those APIs are absent, the script uses Torn site storage with a warning that other site scripts could read it. An available manager storage API failing does not silently trigger that fallback. Use a restricted key.

Appearance preferences, the Recent finds open/closed choice and a deliberately saved API key can persist locally. Finds history and prices stay in page memory and are not stored between visits. Browser/manager backups and synchronisation are outside the script's control. Never publish keys, account-history screenshots or storage exports in this public repository.

## Troubleshooting and verification

For a missing panel, check the script is enabled, the City page is allowed and only one copy is running, then reload the visible map. For an unconfirmed map, let Torn finish loading and try Scan now. The remaining v1.3.2 error wording may refer to a reader-status line that has since been removed; report the visible warning instead.

If prices load but history does not, check the API key's City find log permission and the selected summary mode. If results look old, check the update time and load them again. A failed key save is reported rather than silently claimed successful.

The iPad/Tampermonkey success is a user report, not certification for every device. Previous offline Chromium checks covered core controls, touch-style startup and mocked map/API data. The repository's new GitHub workflow checks JavaScript syntax and release metadata only. It does not replace live Torn testing, and no live newly spawned-item test was performed during repository setup.

Report issues with the script version, device, browser, manager and exact error. Remove private information from screenshots and never include an API key. This is an independent project, not an official Torn product or a claim of staff approval.
