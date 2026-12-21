import {SvgWebSocket} from "./websocket.js";
import {SvgAudio} from "./audio/audio.js";
import {Logger} from "./utils/logger.js";
import {Event} from "./events.js";
import {onSpeakingChange, onVolumesChange} from "./audio/receive-volumes.js";
import * as SkinUrl from "./skin-url.js";
import * as Gamepad from "./gamepad.js";
import * as SessionHandoff from "./session-handoff.js";
import {fetchWebConfig, defaultWebConfig} from "./config.js";
import {VoiceController} from "./voice.js";

/**
 * @import {SvgClientOptions} from "./utils/types.js"
 */

export {Event};

const PUBLIC_EVENT_NAMES = new Set(Object.values(Event));

/**
 * UI-independent SVG protocol client (audio + websocket).
 * Default UI loads {@code svg.js} (relative) and uses only this public surface.
 *
 * @example
 * const client = new SvgClient();
 * client.registerEvent(client.Event.LEAVE_VC, () => { ... });
 * await client.load();
 * await client.start();
 * await client.connect({ username, password }, location);
 */
export class SvgClient {

    /**
     * @param {SvgClientOptions} [options]
     */
    constructor(options = {}) {
        /** @private */
        this.audioController = null;
        /** @private */
        this.audioRuntime = null;
        this.options = options;
        /** @private */
        this.webSocketController = null;
        /** @type {"password"|"token"|"both"} */
        this.authType = ["token", "both"].includes(options.authType) ? options.authType : "password";
        /** @type {Map<string, Set<Function>>} */
        this.#hostListeners = new Map();
        this.#wired = false;
        this.#loaded = false;
        this.#connectStatusHandler = null;

        /** Listen-only event name map (instance — not a static class). */
        this.Event = Event;
        /** Disconnect close-code policy used by the default UI. */
        this.DisconnectPolicy = SvgWebSocket.DisconnectPolicy;
        this.DEFAULT_VAD_START = SvgAudio.DEFAULT_VAD_START;
        this.DEFAULT_VAD_STOP = SvgAudio.DEFAULT_VAD_STOP;
        this.SKIN_FALLBACK = SkinUrl.SKIN_FALLBACK;

        /** @type {import("./config.js").SvgWebConfig} */
        this.config = defaultWebConfig();

        /** @type {VoiceController} */
        this.voice = new VoiceController({
            getAudio: () => this.audioController,
            emit: (name, payload) => this.#emitHost(name, payload),
            vadEnergyEvent: Event.On_VAD_ENERGY_CHANGE
        });
    }

    #hostListeners;
    #wired;
    #loaded;
    #connectStatusHandler;

    /**
     * Load web config + voice prefs from localStorage.
     * Applies floodgate prefix and auth type from config.
     *
     * @param {string|URL|Location} [pageLocation]
     * @returns {Promise<import("./config.js").SvgWebConfig>}
     */
    async load(pageLocation) {
        this.config = await fetchWebConfig(pageLocation);
        this.setAuthType(this.config.authType);
        SkinUrl.setFloodgateUsernamePrefix(this.config.floodgateUsernamePrefix);
        this.voice.loadFromStorage();
        this.#loaded = true;
        return this.config;
    }

    /**
     * Initializes audio + websocket. Calls {@link load} once if not yet loaded.
     *
     * @returns {Promise<void>}
     */
    async start() {
        if (!this.#loaded) {
            await this.load();
        }

        this.audioController = new SvgAudio();
        this.webSocketController = new SvgWebSocket(this.audioController);
        this.webSocketController.setAuthType(this.authType);

        try {
            this.audioRuntime = await this.audioController.initAudio();
        } catch (error) {
            console.error(
                "Audio initialization failed, running in degraded mode.",
                error
            );
            this.#emitHost(Event.LOG, {
                level: "error",
                message: "Audio initialization failed, running in degraded mode.",
                error
            });
        }

        if (this.audioRuntime?.degradedReason) {
            this.#emitHost(Event.LOG, {
                level: "warn",
                message: `[Audio] ${this.audioRuntime.degradedReason}`
            });
        }

        this.webSocketController.initWebSocket();
        this.voice.attachAudio();
        this.#wireBuiltinEvents();
    }

    /**
     * Floodgate username prefix from web config (empty string allowed).
     * @returns {string}
     */
    getFloodgatePrefix() {
        return SkinUrl.getFloodgateUsernamePrefix();
    }

    /**
     * Server auth mode from web config ({@code password}|{@code token}|{@code both}).
     *
     * @param {"password"|"token"|"both"|string} authType
     */
    setAuthType(authType) {
        this.authType = ["token", "both"].includes(authType) ? authType : "password";
        this.webSocketController?.setAuthType(this.authType);
    }

    /**
     * Subscribe to a public library event (listen only).
     *
     * @param {string} eventName {@link Event} value
     * @param {Function} handler
     * @param {boolean} [persistsAfterConnection=true]
     */
    registerEvent(eventName, handler, persistsAfterConnection = true) {
        if (typeof handler !== "function") {
            return;
        }
        if (!PUBLIC_EVENT_NAMES.has(eventName)) {
            console.warn(`SvgClient.registerEvent: unknown public event "${eventName}"`);
            return;
        }
        if (!this.#hostListeners.has(eventName)) {
            this.#hostListeners.set(eventName, new Set());
        }
        this.#hostListeners.get(eventName).add(handler);
        void persistsAfterConnection;
    }

    /**
     * @param {string} eventName
     * @param {Function} handler
     */
    unregisterEvent(eventName, handler) {
        const listeners = this.#hostListeners.get(eventName);
        if (!listeners) {
            return;
        }
        listeners.delete(handler);
    }

    /**
     * Connect using form data and optional page location (for relative /auth + handoff).
     * Owns ticket handoff from the URL hash when present.
     *
     * @param {{username?: string, password?: string, secret?: string}} [data]
     * @param {string|URL|Location} [location]
     * @returns {Promise<void>}
     */
    async connect(data = {}, location) {
        if (!this.webSocketController) {
            console.warn("SvgClient.connect: call start() first");
            return;
        }

        const username = String(data.username ?? "");
        const secret = String(data.password ?? data.secret ?? "");

        this.#emitHost(Event.Client_Connect_Start, {username});

        // Temporary status listener (cleared on next connect/#resetState).
        this.#connectStatusHandler = (status) => this.#onConnectStatus(status);

        const handoff = await SessionHandoff.takeHandoffTicket();
        if (handoff?.ticket) {
            this.webSocketController.connectWithTicket(username, handoff.ticket, this.#connectStatusHandler);
            return;
        }

        void location;
        this.webSocketController.connect(username, secret, this.#connectStatusHandler);
    }

    /**
     * Stop mic and disconnect the voice session.
     * Emits {@link Event.CLIENT_DISCONNECT} then {@link Event.CLIENT_DISCONNECTED}.
     */
    disconnect() {
        this.stopMic();
        this.webSocketController?.disconnect();
        this.#emitHost(Event.CLIENT_DISCONNECT);
        this.#emitHost(Event.CLIENT_DISCONNECTED);
    }

    /**
     * Create a short-lived pop-out handoff id from the current /auth ticket.
     * @returns {string|null}
     */
    preparePopoutHandoff() {
        const ticket = this.webSocketController?.lastTicket;
        const issuedAt = this.webSocketController?.lastTicketIssuedAt ?? 0;
        if (!ticket || Date.now() - issuedAt >= 55_000) {
            return null;
        }
        return SessionHandoff.createHandoffPayload({ticket});
    }

    /** @returns {boolean} WebSocket open (may still be waiting for Minecraft). */
    isConnected() {
        return !!this.webSocketController?.isConnected();
    }

    /** @returns {boolean} Fully joined after capability handshake. */
    isJoined() {
        return !!this.webSocketController?.isJoined?.();
    }

    /** @returns {boolean} */
    isWaitingForMinecraft() {
        return !!this.webSocketController?.isWaitingForMinecraft();
    }

    /** @returns {boolean} */
    shouldCancelJoinAction() {
        return !!this.webSocketController?.shouldCancelJoinAction();
    }

    /** @returns {{username: string, password: string}|null} */
    getLastCredentials() {
        return this.webSocketController?.lastCredentials ?? null;
    }

    /**
     * @param {string} msg
     */
    sendChat(msg) {
        this.webSocketController?.sendChat(msg);
    }

    /**
     * @param {string} name
     * @param {string} [password]
     */
    joinGroup(name, password) {
        this.webSocketController?.joinGroup(name, password);
    }

    leaveGroup() {
        this.webSocketController?.leaveGroup();
    }

    /**
     * @param {string} name
     * @param {string} [password]
     * @param {string} [type]
     */
    createGroup(name, password, type) {
        this.webSocketController?.createGroup(name, password, type);
    }

    // --- Audio façade (device selection stays on client; transmit under voice) ---

    /** @returns {Promise<{mics: MediaDeviceInfo[], speakers: MediaDeviceInfo[]}>} */
    getAudioDevices() {
        return this.audioController.getAudioDevices();
    }

    /**
     * @param {string} deviceId
     * @returns {Promise<void>}
     */
    setOutputDevice(deviceId) {
        return this.audioController.setOutputDevice(deviceId);
    }

    /**
     * @param {string} [deviceId]
     * @returns {Promise<void>}
     */
    startMic(deviceId) {
        return this.audioController.startMic(deviceId);
    }

    /**
     * @param {string} [deviceId]
     * @returns {Promise<void>}
     */
    switchMic(deviceId) {
        return this.audioController.switchMic(deviceId);
    }

    stopMic() {
        this.audioController?.stopMic();
    }

    /**
     * @param {HTMLElement|null} el
     */
    setMicIndicator(el) {
        this.audioController?.setMicIndicator(el);
    }

    /**
     * Whether the audio stack can capture a microphone (for UI device lists).
     * @returns {boolean}
     */
    canCaptureMic() {
        return !!(this.audioRuntime?.canCaptureMic
            || this.audioController?.getAudioRuntime?.()?.canCaptureMic);
    }

    // --- Skin / gamepad helpers (instance methods; not static classes) ---

    mcHeadsUrl(identifier, size) {
        return SkinUrl.mcHeadsUrl(identifier, size);
    }

    resolveSkinIdentifier(name, uuid) {
        return SkinUrl.resolveSkinIdentifier(name, uuid);
    }

    getConnectedGamepad() {
        return Gamepad.getConnectedGamepad();
    }

    getGamepadButtonName(index) {
        return Gamepad.getGamepadButtonName(index);
    }

    #onConnectStatus(status) {
        // Host STATUS_CHANGE is already bridged; map high-level connect lifecycle here.
        if (status?.waitingForMinecraft) {
            this.#emitHost(Event.CLIENT_CONNECTING, status);
            return;
        }
        if (status?.connected) {
            this.#emitHost(Event.Client_Connected, status);
            this.#emitHost(Event.CLIENT_CONNECTED, status);
            return;
        }
        this.#emitHost(Event.CLIENT_DISCONNECTED, status);
    }

    #wireBuiltinEvents() {
        if (this.#wired || !this.webSocketController) {
            return;
        }
        this.#wired = true;

        this.webSocketController.addEventListener("statusChange", (status) => {
            this.#emitHost(Event.STATUS_CHANGE, status);
            if (status?.reason === "left the game"
                || status?.code === 4003
                || status?.code === 1000
                || status?.code === 1001) {
                this.#emitHost(Event.LEAVE_VC, status);
            }
        }, true);

        this.webSocketController.addEventListener("message", (data) => {
            this.#emitHost(Event.MESSAGE, data);
        }, true);
        this.webSocketController.addEventListener("voicePlayers", (data) => {
            this.#emitHost(Event.VOICE_PLAYERS, data);
        }, true);
        this.webSocketController.addEventListener("groups", (data) => {
            this.#emitHost(Event.GROUPS, data);
        }, true);

        onSpeakingChange((payload) => this.#emitHost(Event.SPEAKING_CHANGE, payload));
        onVolumesChange((payload) => this.#emitHost(Event.VOLUMES_CHANGE, payload));
    }

    #emitHost(eventName, payload) {
        const listeners = this.#hostListeners.get(eventName);
        if (!listeners) {
            return;
        }
        for (const handler of listeners) {
            try {
                handler(payload);
            } catch (e) {
                console.error(`SvgClient event ${eventName} handler failed`, e);
            }
        }
    }
}

/** Prototype maps so custom UIs can read names before constructing. */
SvgClient.prototype.Event = Event;
SvgClient.prototype.DisconnectPolicy = SvgWebSocket.DisconnectPolicy;
SvgClient.prototype.DEFAULT_VAD_START = SvgAudio.DEFAULT_VAD_START;
SvgClient.prototype.DEFAULT_VAD_STOP = SvgAudio.DEFAULT_VAD_STOP;
SvgClient.prototype.SKIN_FALLBACK = SkinUrl.SKIN_FALLBACK;

/** Saved login helper (not a SvgClient static class). */
export function savedLogin() {
    return SvgWebSocket.savedLogin();
}

/** Logger for optional UI console lines (prefer listening to {@link Event.LOG}). */
export {Logger};

if (typeof globalThis !== "undefined") {
    globalThis.SvgClient = SvgClient;
    globalThis.SvgSavedLogin = savedLogin;
    globalThis.SvgLogger = Logger;
    // Free helpers (not SvgClient statics) for UI modules that need skins/gamepads.
    globalThis.SvgMcHeadsUrl = SkinUrl.mcHeadsUrl;
    globalThis.SvgResolveSkinIdentifier = SkinUrl.resolveSkinIdentifier;
    globalThis.SvgGetConnectedGamepad = Gamepad.getConnectedGamepad;
    globalThis.SvgGetGamepadButtonName = Gamepad.getGamepadButtonName;
    globalThis.SvgOnVolumesChange = onVolumesChange;
    globalThis.SvgOnSpeakingChange = onSpeakingChange;

    // Sourcemaps ship as svg.js.map but are not linked (external) so browsers do not
    // download them unless debug is on — then we log the map URL for DevTools.
    try {
        const debugOn = globalThis.debug === true
            || (typeof localStorage !== "undefined" && localStorage.getItem("debug") === "true");
        if (debugOn && typeof document !== "undefined") {
            const base = document.currentScript?.src || globalThis.location?.href;
            if (base) {
                console.info("[SVG] debug: source map at", new URL("svg.js.map", base).href);
            }
        }
    } catch {
        // ignore
    }
}
