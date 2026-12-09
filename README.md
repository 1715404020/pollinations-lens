# Pollinations Lens

[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

Point your camera at anything and a Pollinations vision model explains what it sees — what is
in the frame, why it matters, and what to look at next. It is a mobile-friendly web app: take a
photo or upload one, ask a question about it, and optionally hear the answer read aloud.

Every request is made from the visitor's own browser with **their own** Pollinations credentials,
so the calls are billed to their Pollinations balance and the app never holds a shared key.

## How the sign-in works

The app uses the Pollinations OAuth **device flow** (RFC 8628) — the same flow the `polli` CLI
uses with `polli auth login`:

1. The page asks `https://enter.pollinations.ai/api/device/code` for a device code.
2. It shows a short user code and a link to `https://enter.pollinations.ai/device`.
3. The visitor approves the code in their Pollinations account.
4. The page polls `https://enter.pollinations.ai/api/device/token` and receives an access token,
   which is kept in `localStorage` of that browser only.

Nothing is pasted into the page and no secret key is embedded in the repository. **Visitors do not
need to create an API key**: the device flow above signs them in with their normal Pollinations
account and returns the token the page needs. A key page is only useful for people who want to use
the API directly from a terminal.

## What it calls

| Purpose | Call |
| --- | --- |
| Sign in | `POST https://enter.pollinations.ai/api/device/code`, `POST https://enter.pollinations.ai/api/device/token` |
| Look at the photo | `POST https://gen.pollinations.ai/v1/chat/completions` with the frame as an `image_url` part |
| Read the answer aloud | `POST https://gen.pollinations.ai/v1/audio/speech` |
| Show the remaining balance | `GET https://gen.pollinations.ai/account/balance` |

Default models: `openai/gpt-5.4-nano` (vision) and `openai/tts-1` (speech). Both are regular
paid models — they spend the visitor's own balance, and neither is a `paid_only` model.

## Privacy

The captured frame is sent to the Pollinations API for analysis and is not stored by this app.
The token stays in the browser's `localStorage`; clearing site data signs the visitor out.

## Run it locally

```bash
python -m http.server 8080
# open http://localhost:8080
```

The camera needs a secure context, so use HTTPS (or `localhost`) when testing.

## License

MIT — see [LICENSE](LICENSE).
