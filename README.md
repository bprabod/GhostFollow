# GhostFollow

A browser-only Instagram non-follow-back checker.

## How it works
1. In Instagram's Accounts Center, request a download of your information.
2. Choose **JSON** format and include **Followers and Following**.
3. Upload the original ZIP file to GhostFollow.
4. GhostFollow reads the follower/following JSON files from the ZIP in your browser and compares the lists.

## Privacy design
- No Instagram password or login is requested.
- The ZIP contents are processed locally in the browser; this app does not send the ZIP to a GhostFollow backend.
- No database or account system is used.
- Users should upload only their own Instagram export.

The page loads JSZip from cdnjs to read ZIP archives. The archive contents are not sent to that CDN.

## Supported export
Instagram data export in JSON format containing:
- `followers_and_following/followers_1.json` (also supports numbered follower parts)
- `followers_and_following/following.json`

The app searches the archive by filename, so it can also handle exports with an extra parent folder.

## Important limitations
- Results show accounts in the supplied export that the user follows but that are not in the supplied follower list.
- This does not identify historical unfollows. Historical changes require comparing separate exports over time.
- Export structure can change; use a recent Instagram JSON export.

## Run locally
Open `index.html` in a modern browser. For deployment, publish the repository with GitHub Pages.
