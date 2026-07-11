# Cinematic credits

Boss-intro cinematics and the title loop were generated with **Higgsfield**
(https://higgsfield.ai) via its MCP server on 2026-07-11, using
image-to-video (Kling family, 5s, 720p) seeded with our own renders of the
in-game characters (Quaternius CC0 models, rendered by the dev-only
`/dev/stage` harness — see `public/models/CREDITS.md` for model provenance).

Generated on the account owner's paid Higgsfield plan; commercial-use terms
per Higgsfield's ToS at generation time apply to the video outputs. The
seed images derive exclusively from CC0 assets and our own code.

| File | Seed | Duration |
|---|---|---|
| title-loop.mp4 | overworld render | ~5s |
| boss-void-serpent.mp4 | Dragon Evolved render | ~5s |
| boss-frost-fang.mp4 | Yeti render | ~5s |
| boss-storm-eye.mp4 | Hywirl render | ~5s |

All compressed with ffmpeg (`-an -crf 28`, audio stripped for
autoplay-safety). The runtime treats these files as optional — deleting
them changes nothing except the intros no longer play.
