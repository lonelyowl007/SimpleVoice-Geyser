/**
 * Public event names for custom UIs wiring into {@link SvgClient}.
 * UI may only listen — never emit these from the page.
 */
export const Event = Object.freeze({
    STATUS_CHANGE: "statusChange",
    MESSAGE: "message",
    VOICE_PLAYERS: "voicePlayers",
    GROUPS: "groups",
    /** Fired when the voice session ends (disconnect / leave). */
    LEAVE_VC: "leaveVc",
    SPEAKING_CHANGE: "speakingChange",
    VOLUMES_CHANGE: "volumesChange",

    /** Lib finished disconnect (mic stopped); UI cleans chrome. */
    CLIENT_DISCONNECT: "CLIENT_DISCONNECT",
    /** Waiting for Minecraft join / pending countdown. */
    CLIENT_CONNECTING: "CLIENT_CONNECTING",
    /** Fully joined (connected). */
    CLIENT_CONNECTED: "CLIENT_CONNECTED",
    /** Session ended / not connected. */
    CLIENT_DISCONNECTED: "CLIENT_DISCONNECTED",

    /** Auth/WS connect attempt started. */
    Client_Connect_Start: "Client_Connect_Start",
    /** Past capability handshake; ready for audio. */
    Client_Connected: "Client_Connected",

    /** Mic energy for VAD meter. */
    On_VAD_ENERGY_CHANGE: "On_VAD_ENERGY_CHANGE",

    /** Library log line (replaces UI reading AudioRuntime for degraded reasons). */
    LOG: "LOG"
});
