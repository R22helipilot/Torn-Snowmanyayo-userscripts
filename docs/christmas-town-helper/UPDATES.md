# Publishing and updates

**One maintained file** on `main` supplies both channels. Pick one per installation.

| Installation | What checks for releases |
| --- | --- |
| GitHub | Tampermonkey reads the stable raw userscript via its update and download metadata. Both URLs use the same file, so a separate metadata copy cannot go stale. |
| Greasy Fork | After the author enables Automatic sync, Greasy Fork periodically reads the GitHub file. Managers installed from Greasy Fork check Greasy Fork's own update address. |

## One-time Greasy Fork publication

For a new listing, sign in to the intended Greasy Fork author account and open [Import scripts](https://greasyfork.org/en/import). If this adaptation already has a listing under your account, open its **Sync** page instead. Leave the upstream script and City Finds listings untouched.

**Code URL** · select JavaScript and **Automatic**.

```text
https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/christmas-town-helper.user.js
```

Review the imported title, version, MIT licence and match rule. Choose English and the normal userscript type. Importing can make the script public. If you want the description in place before the first publication, use [Post a script](https://greasyfork.org/en/scripts/new) with the complete JS file and HTML description, then configure the same code URL in **Sync**. Use only one of these routes.

**Default additional info** · choose HTML and enter this separate URL in the description sync field, if available.

```text
https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/docs/christmas-town-helper/GREASYFORK-DESCRIPTION.html
```

Save with **Update and sync now**. Check the listing preview for headings, credits and the correct version. If you prefer to edit the description manually, paste the contents of [GREASYFORK-DESCRIPTION.html](GREASYFORK-DESCRIPTION.html) into the HTML additional information field. A manual paste will need manual description updates. Never put the description in the script-code field.

For Automatic sync, no webhook or personal token is needed. This process is periodic. GitHub Actions checks the source and cannot switch on a Greasy Fork listing.

## Moving a previously pasted copy to automatic updates

Install the raw link or use the Greasy Fork listing once it is live. Confirm Tampermonkey recognises the same name and namespace. If it offers a second copy, pause and check the existing entry. Its identity is `Christmas Town Helper — iPad & PC` with namespace `steve.ct.helper.ipad`. Check that the manager allows updates. Use its update check and verify the toolbar version after reloading Torn. A pasted v4.0.3 copy has no remote update address and cannot discover this change on its own.

## Future releases

1. Change [the single userscript](../../christmas-town-helper.user.js) on a branch. Increase `@version` and `CT_VERSION` together. Keep the same filename, namespace and storage keys. Keep author credits and the licence with the source.
2. Update the user guide, release notes and HTML description as appropriate. Do not add keys, personal backups or player data.
3. Run the commands below in the repository root with Python 3 and Node 24. Open a pull request and check **Check Christmas Town Helper** before merging. Test live layout changes separately.
4. Merge to `main` when ready for release. A direct push to main is immediately available for download. The workflow is a check, not a publication gate. Confirm the public raw version and, after syncing, the version on Greasy Fork.
5. If a published change needs to be withdrawn, restore the previous working logic and give it a new, higher version. Clients may ignore a downgrade.

```sh
node --check christmas-town-helper.user.js
python3 tools/check-christmas-town.py
node --test tests/christmas-town-helper/*.test.cjs
```

The workflow also compares changed code against the previous Git revision. For release 4.0.4 it checks a frozen SHA-256 fingerprint. The tests run on local fixtures without Torn credentials.

[Greasy Fork code rewriting](https://greasyfork.org/en/help/rewriting) · [Greasy Fork source for import and sync options](https://github.com/greasyfork-org/greasyfork/blob/main/config/locales/en.yml) · [Tampermonkey update metadata](https://www.tampermonkey.net/documentation.php?locale=en&q=update_url)
