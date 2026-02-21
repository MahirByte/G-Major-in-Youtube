# G Major in Youtube (Chrome Extension)

This extension adds a 6-layer audio stack to YouTube videos:

1. Pitch -5 + Monster-style coloring
2. Pitch -5
3. Pitch +4
4. Pitch +4
5. Chipmunk-style coloring
6. Pitch +5 + Chipmunk-style coloring

## Install

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select this folder

## Use

1. Open a YouTube video page.
2. Click the extension icon.
3. Enable/disable the effect, adjust wet mix, master gain, and each layer gain.
4. Click **Reattach Audio Graph** if the video/player was replaced by YouTube navigation.

## Notes

- This is an approximation of the requested voice styles using Web Audio nodes.
- Works best on watch pages with a single active `<video>` element.
