# Original files

Unmodified files from [jacklh9/StarTrek_BASIC](https://github.com/jacklh9/StarTrek_BASIC)
(commit `46560f1`), by Jack Hamilton. They are kept here as the reference for the port
and as the input for `tools/convert-gfx.mjs`.

| Folder | Contents |
| --- | --- |
| `source/` | GW-BASIC programs exported as text. Encoded in CP437: in VS Code use "Reopen with Encoding" → "DOS (CP 437)". |
| `gfx/` | Graphics saved with `BSAVE` from CGA screen memory (640x200, 1 bit per pixel). |
| `data/` | `006.DAT`, the initial hall of fame records. |

## Graphics files

Every file starts with the 7-byte `BSAVE` header (`FD`, segment, offset, length), followed by
raw CGA memory. CGA stores even scanlines at offset 0 and odd scanlines at offset 8192,
80 bytes (640 pixels) per scanline, high bit = leftmost pixel.

| File | Loaded by | Contents |
| --- | --- | --- |
| `00K.GFX` | `002.BAS` | Bridge: main viewer, sector map frame, side panel |
| `00L.GFX` | `004.BAS` | Hall of fame with Deep Space station |
| `00M.GFX` | `005.BAS` | Ten Forward, background for the credits |
| `00N.GFX` | not loaded | Station alone (unused) |
| `00O.GFX` | not loaded | Top officers table (unused) |
| `00A`–`00J.GX1/.GX2` | `001.BAS`, `003.BAS` | Top 96 scanlines (main viewer) with different pictures; `.GX1` holds the even scanlines, `.GX2` the odd ones |
