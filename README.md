# Torn-Snowmanyayo-userscripts

Public source for Torn userscripts by **Snowmanyayo [4465060]**.

## Scripts

| Script | Source | Documentation |
| --- | --- | --- |
| Torn - City Finds Enhanced | [city-finds-enhanced.user.js](city-finds-enhanced.user.js) | [User guide](docs/city-finds-enhanced/README.md) / [Updates](docs/city-finds-enhanced/UPDATES.md) |
| Christmas Town Helper — iPad & PC | [christmas-town-helper.user.js](christmas-town-helper.user.js) | [User guide](docs/christmas-town-helper/README.md) / [Updates](docs/christmas-town-helper/UPDATES.md) |
| Highlight Yourself Everywhere | [highlight-yourself-everywhere.user.js](highlight-yourself-everywhere.user.js) | Existing script; unchanged by the City Finds repository setup. |

## Christmas Town Helper updates

[Install or update from GitHub](https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/christmas-town-helper.user.js) · [Release checks](../../actions/workflows/christmas-town-check.yml) · [Greasy Fork setup](docs/christmas-town-helper/UPDATES.md)

Use one installation per browser. The GitHub copy checks this repository for new versions. Greasy Fork installations use the listing's own update channel. The [MIT licence and original credits](docs/christmas-town-helper/LICENSE.txt) apply to this adaptation.

## City Finds Enhanced updates

The working **v1.3.2** source is published here with its existing name, namespace and storage identifiers. It is byte-for-byte identical to the confirmed-working release. No UI, font, permission or gameplay behaviour has been changed for GitHub hosting.

The intended distribution route is **GitHub -> Greasy Fork -> userscript manager**. GitHub preparation is complete; the Greasy Fork listing owner still needs to enable its synchronisation setting. Follow the [one-time setup guide](docs/city-finds-enhanced/UPDATES.md).

Stable raw code URL for Greasy Fork synchronisation:

```text
https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/city-finds-enhanced.user.js
```

The [approved HTML description](docs/city-finds-enhanced/GREASYFORK-DESCRIPTION.html) can be synced as default additional information. Users should install through the existing Greasy Fork listing so their manager receives its update-source metadata. A local ZIP installation may need a one-time update from that listing; do not uninstall it first.

Future code releases must increase the script version. Keep the source filename stable and test changes on a separate branch before merging into `main`. Once Greasy Fork Automatic sync is enabled, `main` becomes a publication source.

## Checks

[Check City Finds Enhanced](../../actions/workflows/city-finds-check.yml) runs syntax and selected release-metadata checks on relevant pushes and pull requests. It does not use Torn API credentials or publish the script. No mandatory branch-protection rule was configured, so a failed check does not itself stop a direct commit or Greasy Fork sync.

The original v1.3.2 SHA-256 is:

```text
58da284a59c9e02bbcdda469f47374f8e638c721676090e499ccb2f86087796e
```

## Privacy and licence

Do not commit API keys, browser storage exports or private account history. City Finds stores an entered key locally only when the user saves it; no personal key is bundled in this repository's City Finds source. Its [MIT licence](docs/city-finds-enhanced/LICENSE.txt) is scoped to that script and its documentation. Refer to each other script's own licence metadata.
