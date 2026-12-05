# Artsiom’s Personal Guide / Персональный путеводитель Артёма

Mobile-first bilingual guide for voluntary self-reflection. Short blocks, optional text, skip/pause, local draft, review and JSON export. Private access links enable consent-based cloud autosave. No analytics, external fonts, public credentials or diagnostic scoring.

## Preview

Run `node server.js`, open http://127.0.0.1:4173. Run `node --test tests/*.test.js` for question schema checks.

## Deployment

Create a GitHub repository, push the project to its main branch, and enable GitHub Pages with GitHub Actions as source. The workflow publishes only the five allowlisted public assets. Never commit participant exports or identifying information. GitHub Pages hosting is public; noindex is not access control.

For each new block, update the `block` query in the Home link, stylesheet/script references in `index.html` and both imports in `app.js` to the active block ID. Keep the asset `rev` values equal; increment the revision for asset changes within the same block. Telegram guide links include the active block in the page query, while access keys stay in the fragment. These versions prevent a cached page or module from showing the previous block after publication. The release test checks the complete asset graph.

## Private autosave

The public site is a local-only demo. A private fragment link enables cloud mode; the access key is removed from the address bar and retained in sessionStorage. Test and participant links have separate local drafts and server-enforced repository namespaces. Keep links private. They grant write access, not read access, and are bearer credentials. Shared browser profiles are not private from other people using the profile.

After explicit consent, changes are debounced and saved through the Cloudflare Worker to `DemonazGH/personal-guide-data`. Network failures keep the draft locally and retry with bounded backoff while the page can run, including when the browser initially reports offline. Focus, pageshow and visibility changes retry pending saves; pagehide and hiding the page flush the latest pending snapshot without the debounce delay. Small requests use fetch keepalive for best-effort delivery if the page unloads. Mobile browsers can still suspend or terminate a page, so this is not a guarantee of sending after it closes. The finish screen prominently distinguishes pending, failed and acknowledged saving; only acknowledgement displays a check mark and permission to close the page, with a retry button on failure. Device changes do not restore answers from the server. The Worker offers no answer-read endpoint.

Server configuration is in `worker/wrangler.jsonc`. Deploy with `node node_modules/wrangler/bin/wrangler.js deploy --config worker/wrangler.jsonc`. Required secrets: `GITHUB_TOKEN` (fine-grained, Contents write, only the private data repository), `TEST_TOKEN_HASH`, `PARTICIPANT_TOKEN_HASH` (SHA-256 hashes of independent 32-byte random hex tokens). No raw credentials belong in code, Git, logs or public assets. Worker request logging is disabled. CORS is defense-in-depth; bearer authentication enforces access. Rotate the GitHub token before its configured expiry.

Records: `test/<session UUID>/first-steps-v1.json` and `participant/<session UUID>/first-steps-v1.json`. The Worker validates the question schema, ignores any client-provided mode, rejects stale revisions, and acknowledges only successful storage. Concurrent revisions retry using GitHub file SHAs. Tests cover auth, origin, namespace isolation, Unicode, stale writes, consent and offline queue behavior.

Cloudflare processes the submitted answers and GitHub stores them. The welcome screen discloses this before consent, including review with AI. Removing answers on a device does not delete remote records. Git retains previous commits; a full remote erasure requires removing the history containing those records, not merely deleting a current file. No automated deletion is performed. AI review runs in the private Codex chat through a local heartbeat, independently of the answer-saving Worker.

## Pilot limits

Downloads contain plain-text answers. The participant can review answers and download a copy. There is no dashboard or automatic next-set generation yet. Never send answers to a public repository or Issues. The local demo never transmits answers. Proposed next questions are discussed with Dzmitry before publication.

## My plans / Мои планы

`plans/` is a separate bilingual application for creating, editing and deleting personal events through title, date and time fields. Dates and times are shown as Europe/Minsk wall time. It does not create questionnaire answers or event reminders. The questionnaire and its published historical schemas are unchanged.

Open it through the Compass `Мои планы` menu button or `/plans` command. Telegram Mini App launch data is verified on the Worker for each request using the official bot-token HMAC and a bounded authentication age. Only the registered participant can access the participant event store. The registered administrator has a separate test store; the questionnaire bearer credentials never grant event access. Anonymous browser visits provide an explicitly labelled in-memory preview. An invalid or expired Telegram session never falls back to that preview.

Before the first online write, the application asks for separate consent and explains that Cloudflare processes events and GitHub stores them privately in Dzmitry's repository. As repository owner, Dzmitry can read that data. Event data and Telegram launch credentials are not stored in browser localStorage or sessionStorage. The API returns no registration IDs or raw credentials, and all responses prohibit caching.

`GET /plans` returns the authenticated account's list. `POST /plans/events`, `PATCH /plans/events/:id`, `DELETE /plans/events/:id` and `POST /plans/events/:id/restore` mutate it. Every write requires the latest list revision and explicit consent; GitHub SHA conflicts fail without overwriting another change. Network failures do not claim a successful save. The client does not automatically retry a mutation with uncertain results.

Private event records use `plans/participant/events.json` or `plans/test/events.json`, outside the participant-answer monitor's paths. Delete removes a record from the visible list and offers undo. A tombstone and prior Git history can remain in private storage; the application explains this and directs full-erasure requests to Dzmitry. No automatic Git history deletion is performed. The public deployment explicitly allowlists the three application assets in addition to the five questionnaire assets.

## Next-set review

Review only consented participant answers from the private repository or an explicitly shared export. Separate quoted observations, competing explanations, unknowns and follow-up questions. Never infer a diagnosis, motivation or symptom from a skipped question or single choice. Respect a request not to continue. Give the participant a way to correct summaries. Update questions only as a new block with a new storage key and stable choice IDs, preserving the previous export schema.

Starting with block 17, new blocks carry `requiresFinish:true`. Autosave sends drafts with `completed:false`; filling the last question does not complete a block. A prominent finish button becomes available when every question has a choice, non-empty optional text, or an explicit skip. Next does not silently skip blank questions. Editing an answer reopens a completed block. The Worker independently validates all questions before accepting completion, while preserving the legacy schemas.

`node scripts/review-answers.mjs` reads completed `requiresFinish` participant records through authenticated `gh`, maps choices to Russian, and reports new or changed blobs. Test answers and bot registration files are excluded. A local Codex heartbeat reviews new completions in the existing private chat at 09:00, 12:00, 15:00, 18:00, 21:00 and 00:00 Europe/Warsaw, and stays quiet otherwise. It then runs `node scripts/review-answers.mjs --mark <path> <sha>`; the helper verifies the latest completed record before writing the ignored local `private/review-seen.json`. `--baseline` covers legacy blocks through 16 only and never consumes a new completion. Local monitoring requires the Codex host to be running; website saving and Telegram messages run independently in Cloudflare.

## Compass Telegram bootstrap

`worker/telegram.js` handles private invitation registration and `/start`, `/guide`, `/status`, `/stop`, `/resume`, `/help`. Unknown accounts and groups are ignored. Admin gets the test guide link; participant gets the participant link. Role bindings and opt-out state live in the private data repository under `compass/`. Each role can bind once; rebinding requires deliberate administrative intervention. No questionnaire answers are exposed by bot commands.

Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_SETUP_KEY, TELEGRAM_ADMIN_INVITE, TELEGRAM_PARTICIPANT_INVITE, TELEGRAM_TEST_ACCESS, TELEGRAM_PARTICIPANT_ACCESS. Never commit these or invite URLs. Authenticated POST /telegram/setup verifies the bot username and registers the webhook and command menu. Webhook validates Telegram's secret header, permits only private user chats, and persists processed update IDs before replying. If sending fails after persistence, the command reply may be lost; users can issue the command again. Webhook uses max_connections=1; GitHub SHA conflicts fail closed for retry.

Compass sends one new-block message after successful Pages deployment when `questions.js` changes, or after a manual workflow run. It uses the dedicated TELEGRAM_NOTIFY_KEY endpoint. The Worker checks the live site block ID before sending. A Cloudflare cron at 18:00 UTC sends a daily reminder at 21:00 Europe/Minsk, stopping when any participant record for the current block is completed. Both paths respect enabled=false (/stop). Test records never count as participant completion. Events in My Plans do not schedule Telegram messages.

`/recipe` opens a short Russian recipe with a cooking timer. The countdown is stored in the browser and works without sending data to the Worker. Telegram may suspend sound when its Mini App is in the background.

The optional `COMPASS_PERSONAL_REMINDERS` Worker secret contains `standalone`, `primary`, and `followUp` entries, each with a UTC `cron` matching a Wrangler trigger and a `text` string. `primary` also has `buttonText` for the acknowledgement button. The reminders go only to the registered participant and respect `/stop`. The follow-up requires a successful primary delivery that Minsk day without an acknowledgement. Re-run the authenticated Telegram setup after deployment to subscribe the webhook to `callback_query` and register `/recipe`. This updates the bot configuration without sending a message.

Delivery records are private at compass/deliveries/. Atomic creation prevents duplicate sends for a block publication or Minsk calendar day. Claims are written before sending; an uncertain failure requires manual review rather than automatic retry, because Telegram has no sendMessage idempotency key. GitHub Actions marks notification failures visibly. Never delete a claim to retry without checking whether Telegram accepted the first message. Publish the updated Worker before publishing a new questionnaire block, as required for answer validation too.

After a successfully saved explicit finish of the current participant block, Compass sends a short B2 English thank-you without answer contents. The delivery key is `<blockId>-completion`, once per block across sessions and revisions. Drafts, legacy blocks, test mode, and disabled registrations do not send thanks. Work runs through `ctx.waitUntil`; Telegram failures never change a successful answer-save response. A save retry can recover a pending notification using the persisted snapshot, with the same durable claim protection against duplicates.

## Probes / Пробы

`probe/` holds short behaviour probes: a small task instead of a questionnaire. The first one, «Сломанная игра» (`broken-game-v1`), is an original one-screen game (a robot collects batteries and avoids two drones) with five deliberate bugs. One bug is shown as an example; the participant reports the rest with «Нашёл ошибку», choosing a category and optionally writing in their own words. A report counts only if the player could actually have seen that bug (for example, the wall bug counts after the robot has entered a wall). The end screen asks whether they want another probe, what was boring or annoying, and what to do next, then reveals all five bugs.

Without an access key the page is a local demo and sends nothing. With the same private fragment link as the guide (`probe/#access=…`, `&mode=test` for Dzmitry's test key) and after the participant ticks consent, the page saves to the Worker's `POST /probes`. Saved facts: first open time, first start, last activity, number of visits, seconds with the page visible, games played, best score, which bugs were observable, every report with time, category, own words and match status, the found list, finish reason and the end answers. Records go to `probes/<mode>/<session UUID>/<probeId>.json`, outside the answer review paths; probes send no Telegram messages. Deploy the Worker before giving out a participant probe link.

If the Pages deploy step fails, re-running the same workflow run fails again with "Multiple artifacts named github-pages". Publish with a new commit to main instead. Do not use a manual workflow run for this: it always sends the new-block Telegram message.
