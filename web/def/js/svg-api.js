/**
 * Bridge to the bundled library global ({@code svg.js}).
 * Default UI modules must import from here — never from {@code web/lib/**}.
 *
 * Audio/volume/transmit APIs live on {@code client.voice}; do not call library events.
 */

const Api = globalThis.SvgClient;

if (!Api) {
    throw new Error("svg.js must load before UI modules (missing globalThis.SvgClient)");
}

export const SvgClient = Api;
/** Event name map from the library instance prototype. */
export const Event = Api.prototype.Event;
export const DisconnectPolicy = Api.prototype.DisconnectPolicy;
export const DEFAULT_VAD_START = Api.prototype.DEFAULT_VAD_START;
export const DEFAULT_VAD_STOP = Api.prototype.DEFAULT_VAD_STOP;
export const SKIN_FALLBACK = Api.prototype.SKIN_FALLBACK;

export const Logger = globalThis.SvgLogger;
export const savedLogin = globalThis.SvgSavedLogin;

export const mcHeadsUrl = (...args) => globalThis.SvgMcHeadsUrl(...args);
export const resolveSkinIdentifier = (...args) => globalThis.SvgResolveSkinIdentifier(...args);
export const getConnectedGamepad = (...args) => globalThis.SvgGetConnectedGamepad(...args);
export const getGamepadButtonName = (...args) => globalThis.SvgGetGamepadButtonName(...args);
export const onVolumesChange = (handler) => globalThis.SvgOnVolumesChange(handler);
export const onSpeakingChange = (handler) => globalThis.SvgOnSpeakingChange(handler);
