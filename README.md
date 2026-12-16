# GhostFollow

A browser-only checker that finds accounts you follow that do not follow you back.

## Correct comparison
Not following you back = Following minus Followers.
- Following is the set of accounts the Instagram account owner follows.
- Followers is the set of accounts following the Instagram account owner.
- Results contain usernames present in Following and absent from Followers.

## Use
1. In Instagram Accounts Center, request a download of your information.
2. Include Followers and following and select All time.
3. Choose JSON or HTML and download the original ZIP.
4. Upload that single ZIP to GhostFollow. Do not extract it.

The parser recognizes numbered follower parts and following files nested in export folders. If both complete JSON and HTML exports are present, JSON is used; formats are never mixed.

## Privacy
- No Instagram password, login, cookies, or private-account scraping.
- ZIP parsing and comparison happen in the current browser tab.
- The ZIP file itself is not sent to a GhostFollow backend; there is no GhostFollow database.
- JSZip is loaded from a CDN. The library runs in the local browser; the archive is not uploaded to the CDN.
- Use only your own Instagram export. Do not share your ZIP with other people or upload it to unknown services.

## Limits
- Results reflect the date and scope of the export.
- One export cannot identify historical unfollow events.
- Instagram may change export formats; if parsing fails, create a fresh export and check that both lists were included.
- The project has not been verified against every Instagram export variation. Test with your own export locally before relying on results.

## Development
Open index.html in a modern browser or serve the repository with a local static web server. GitHub Pages can host the static files; no backend is required.