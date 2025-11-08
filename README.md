# Spill Your Skill — Battle Screen (Control + Stage)

A projector-ready battle screen with a separate operator window. One click launches both windows and keeps them perfectly in sync.

## Quick Start (One Click)

```bash
# 1) Unzip and enter the folder
cd spill-your-skill-battle-screen

# 2) Install deps
npm install

# 3) Dev one-click (starts Vite and opens Control + Stage)
npm run oneclick:dev

# 4) Production one-click (build, preview, open both windows)
npm run oneclick:preview
```

- Control URL: `/?view=control`
- Stage URL: `/?view=stage&clean=1` (clean top bar; shows a small fullscreen button)

### Hotkeys (Control window)
Space start/pause · ←/→ switch active · N next round · R reset · T/S ±10s · C panel · F fullscreen

## Notes
- If popups are blocked by your browser, the one-click scripts still open **two separate windows/tabs** directly.
- **Audio beep** requires a user gesture (start/pause keys) to comply with browser policies.
- **Fullscreen** must be triggered by a user click; a banner appears if the environment forbids it.

## Customize via URL params
```
?left=Ana&right=Ravi&leftImg=...&rightImg=...&category=Afro-Latin Open Style&rounds=3&duration=60&theme=orange
&view=control|stage&clean=1&selftest=1
```
