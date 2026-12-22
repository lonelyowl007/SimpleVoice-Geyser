# SVG web protocol library (`web/lib`)

UI-independent SimpleVoice-Geyser browser client: WebSocket protocol, audio capture/playback, and a public event API for custom frontends.

Gradle task `bundleWebAssets` (root) compiles this tree with **esbuild** into a single minified browser file **`svg.js`**. A **`svg.js.map`** is produced as an *external* sourcemap (no `sourceMappingURL` in the JS), so browsers only fetch it when you enable debug (`localStorage.debug = "true"` or `window.debug = true` before load — DevTools then shows the map URL). Audio worklets stay unbundled at `web/audio/microphone.js` and `web/audio/speaker.js`.

The default UI shipped with the plugin lives in [`../def`](../def) and loads `svg.js` relatively (so `server.context-path` / reverse-proxy under `/svg` work).

Login and capability packets send the version and build id baked into `svg.js`. Custom UIs do not need `window.PROJECT_VERSION` or `window.BUILD_ID`.

## Minimal custom UI

```html
<script src="svg.js"></script>
<script type="module">
  const client = new SvgClient();
  client.registerEvent(client.Event.CLIENT_DISCONNECTED, (status) => {
    console.log("disconnected", status.disconnectType, status.disconnectDetail);
  });
  client.registerEvent(client.Event.CLIENT_CONNECTED, (status) => console.log("joined", status));
  await client.load(location);
  await client.start();
  await client.connect({ username, password }, location);
  // Transmit: client.voice.setTransmitMode(client.voice.PTT|VAD), audioOn/audioOff/toggleAudio, setGain, …
</script>
```

Public surface: instance methods (`load`, `start`, `connect`, `disconnect`, `voice`, `config`, `registerEvent`, …). Event name maps live on the **instance** (`client.Event`) — not as static classes on `SvgClient`. See `js/client.js` and `js/events.js`.
