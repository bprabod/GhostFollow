# GhostFollow

A privacy-conscious checker that finds accounts you follow that do not follow you back.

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
- The selected ZIP is uploaded to the private `ghostfollow-private-zips` Supabase Storage bucket, then downloaded to the browser for parsing and comparison.
- Storage access is restricted by RLS to the anonymous authenticated user who uploaded the file. Files are stored under that user's UUID folder.
- The browser attempts to delete the ZIP immediately after analysis, including error paths. A server-side cleanup Edge Function and five-minute Cron job provide a 24-hour cleanup path once the Vault key is configured and tested.
- Cloud upload requires explicit user consent and acceptance of the in-app Terms and Privacy Notice. The app limits ZIP size to 100 MB and the bucket allows ZIP MIME types only.
- Saving history is optional and off by default. If enabled, only follower count, following count, not-following-back count, and export format are stored in `public.analysis_history`.
- History uses Supabase anonymous authentication; no email, password, or login form is required. The browser session is local to that browser profile. Clearing browser data or changing devices can make that anonymous history inaccessible.
- To enable saving, turn on Anonymous Sign-Ins in Supabase Authentication provider settings for this project. Row-level security restricts each session to its own records.
- The frontend uses only the Supabase publishable key; never put a service-role or secret key in this repository. The cleanup Edge Function uses the Supabase server-side service-role environment variable only; it is never exposed to the browser.
- JSZip is loaded from a CDN. The library runs in the local browser; the archive is not uploaded to the CDN.
- Use only your own Instagram export. Do not share your ZIP with other people or upload it to unknown services.

## Limits
- Results reflect the date and scope of the export.
- One export cannot identify historical unfollow events.
- Instagram may change export formats; if parsing fails, create a fresh export and check that both lists were included.
- The project has not been verified against every Instagram export variation. Test with your own export before relying on results. The 24-hour cleanup requires adding the service-role key to Supabase Vault as `ghostfollow_service_role_key` and enabling Anonymous Sign-Ins; verify Cron run history before production use.
- Anonymous sign-ins should be protected with CAPTCHA/Turnstile and sensible rate limits before broad production use.

## Development
Open index.html in a modern browser or serve the repository with a local static web server. GitHub Pages hosts the static files; Supabase Auth, Storage, Edge Functions and Cron provide the backend.