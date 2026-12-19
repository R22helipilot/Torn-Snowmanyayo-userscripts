# City Finds Enhanced - update setup

## Setup status

The GitHub source, description and validation workflow are prepared. **Greasy Fork synchronisation has not been enabled by this repository setup.** The listing owner must complete the steps below in their Greasy Fork account. No webhook or Greasy Fork credentials have been added.

Intended route:

**GitHub main branch -> Greasy Fork -> the user's userscript manager**

The source remains the confirmed-working **v1.3.2**, byte-for-byte unchanged. The other userscript in this repository has not been modified.

## One-time Greasy Fork connection

Open your existing **Torn - City Finds Enhanced** listing while signed in as its author. Open the listing's administration/synchronisation controls. Do not create a duplicate listing and do not change the Highlight Yourself Everywhere listing.

Set the code synchronisation URL to this complete raw-file URL:

```text
https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/city-finds-enhanced.user.js
```

Choose **Automatic** for the sync method. This means periodic checking, not an immediate webhook push. Do not select Webhook unless you separately configure the required webhook.

To keep the public description in step with GitHub too, use the **Default additional info** sync field and this URL:

```text
https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/docs/city-finds-enhanced/GREASYFORK-DESCRIPTION.html
```

Use HTML for this description, not Markdown. If you prefer to maintain the listing description separately, leave additional-info syncing disabled and paste the HTML manually.

Select **Update and sync now**. Confirm that Greasy Fork reports a successful sync and shows the expected version. A successful result saying no changes were found is normal when v1.3.2 is already published. Preview the listing after enabling description sync.

Use the raw URL above, not a GitHub `blob` page, a ZIP archive or a URL pinned to an old commit. Do not insert credentials or API keys into either URL.

## Connect an existing manual or ZIP installation

A script installed from a local file or ZIP does not necessarily have an online update source. Once the correct Greasy Fork listing contains v1.3.2, use its normal installation button and accept an update/reinstall of the same City Finds Enhanced entry in your userscript manager. **Do not uninstall it first.**

Confirm the name and namespace match the existing entry, keep only one copy enabled, and check the manager's update settings. Greasy Fork supplies its own update/download metadata in the installable file. The repository source intentionally remains unchanged. If the manager offers a separate duplicate instead of an update, cancel and check the existing entry's identity before proceeding.

Automatic update timing depends on Greasy Fork's sync checks and the user's manager settings. This setup does not force an immediate update on every device.

## Future releases

1. Make changes on a separate branch and open a pull request before merging into `main`. Keep the source filename `city-finds-enhanced.user.js` stable.
2. Increase `@version` for a code release, for example from `1.3.2` to `1.3.3`. Update the internal `document.documentElement.setAttribute(INSTANCE, '...')` version to match. Keep the name, namespace and existing storage identifiers unless a deliberate migration is planned.
3. Test the change. The GitHub check verifies syntax and selected metadata, not live Torn behaviour or full browser compatibility. Review any new permissions or network destinations explicitly.
4. Update the scoped README, HTML description and changelog as appropriate. Keep private API keys, account history and userscript-manager storage exports out of every commit.
5. Merge the reviewed release to `main`. After Automatic sync has been enabled, Greasy Fork can import it on its next check. The author can also trigger a manual sync to publish sooner. Confirm the listing version before telling users it is available.

**After syncing is enabled, main is a publication source.** Editing synced code directly on Greasy Fork can be overwritten by the next sync. Edit the GitHub source instead. A changelog file here is documentation; it is not automatically the Greasy Fork version-history entry.

For a rollback, restore the desired working code but publish it with a new, higher version. Do not assume installed users will accept a lower version automatically.

## Validation and limits

From the repository root:

```sh
node --check city-finds-enhanced.user.js
python3 tools/check-city-finds.py
```

The read-only workflow is `.github/workflows/city-finds-check.yml`. It runs on relevant pushes, pull requests and manual requests. Its first GitHub run passed. It does not contact Torn, require an API key or publish to Greasy Fork.

The checker also requires v1.3.2 to match the original SHA-256:

```text
58da284a59c9e02bbcdda469f47374f8e638c721676090e499ccb2f86087796e
```

No branch-protection rule or mandatory merge gate was configured during setup. A failed workflow does not itself prevent a direct commit to main or Greasy Fork from reading it. Review changes and wait for successful checks before merging.

## Official references

- [Greasy Fork sync options, success messages and version warnings](https://github.com/greasyfork-org/greasyfork/blob/main/config/locales/en.yml)
- [Greasy Fork code rewriting](https://greasyfork.org/en/help/rewriting)
- [Tampermonkey documentation](https://www.tampermonkey.net/documentation.php)
