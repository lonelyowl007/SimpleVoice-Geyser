/**
 * Audio / transmit control surface for {@link SvgClient} ({@code client.voice}).
 */

import {SvgAudio} from "./audio/audio.js";
import * as ReceiveVolumes from "./audio/receive-volumes.js";

const TRANSMIT_MODE_KEY = "svgTransmitMode";
const VAD_SLIDER_KEY = "svgVadSensitivity";
const GAIN_DB_KEY = "svgMicGainDb";
const GAIN_SLIDER_KEY_LEGACY = "svgMicGainPercent";
const GAIN_AUTO_KEY = "svgMicGainAuto";
const GAIN_MAX_DB = 24;

/** @typedef {"ptt"|"voice"} TransmitMode */

/**
 * @param {number} slider 1…100
 * @param {number} defaultStart
 * @returns {{start: number, stop: number}}
 */
export function sensitivityToThresholds(slider, defaultStart = SvgAudio.DEFAULT_VAD_START) {
    const clamped = Math.max(1, Math.min(100, Number(slider) || 50));
    const t = (clamped - 1) / 99;
    const mult = 0.3 * Math.pow(10, t);
    const start = defaultStart * mult;
    const stop = start * 0.5;
    return {start, stop};
}

/**
 * @returns {number} 0…24 dB
 */
function loadSavedGainDb() {
    try {
        const rawDb = Number(localStorage.getItem(GAIN_DB_KEY));
        if (Number.isFinite(rawDb)) {
            return Math.max(0, Math.min(GAIN_MAX_DB, Math.round(rawDb)));
        }
        const legacyPct = Number(localStorage.getItem(GAIN_SLIDER_KEY_LEGACY));
        if (Number.isFinite(legacyPct) && legacyPct > 0) {
            const db = Math.round(20 * Math.log10(Math.max(0.01, legacyPct / 100)));
            return Math.max(0, Math.min(GAIN_MAX_DB, db));
        }
    } catch {
        // ignore
    }
    return 0;
}

export class VoiceController {
    /** Transmit mode: push-to-talk. */
    static PTT = "ptt";
    /** Transmit mode: voice activity detection. */
    static VAD = "voice";

    /**
     * @param {{
     *   getAudio: () => import("./audio/audio.js").SvgAudio|null,
     *   emit: (name: string, payload?: *) => void,
     *   vadEnergyEvent: string
     * }} deps
     */
    constructor(deps) {
        this.#getAudio = deps.getAudio;
        this.#emit = deps.emit;
        this.#vadEnergyEvent = deps.vadEnergyEvent;

        /** @type {TransmitMode} */
        this.#transmitMode = VoiceController.VAD;
        this.#pttActive = false;
        this.#gainAuto = false;
        this.#gainDb = 0;
        this.#vadSensitivity = 50;
        this.#wiredEnergy = false;
    }

    #getAudio;
    #emit;
    #vadEnergyEvent;
    #transmitMode;
    #pttActive;
    #gainAuto;
    #gainDb;
    #vadSensitivity;
    #wiredEnergy;

    /** @returns {typeof VoiceController.PTT} */
    get PTT() {
        return VoiceController.PTT;
    }

    /** @returns {typeof VoiceController.VAD} */
    get VAD() {
        return VoiceController.VAD;
    }

    /**
     * Apply persisted transmit / VAD / gain prefs and wire audio providers.
     */
    loadFromStorage() {
        try {
            const mode = localStorage.getItem(TRANSMIT_MODE_KEY);
            this.#transmitMode = mode === VoiceController.PTT
                ? VoiceController.PTT
                : VoiceController.VAD;
        } catch {
            this.#transmitMode = VoiceController.VAD;
        }

        try {
            const raw = Number(localStorage.getItem(VAD_SLIDER_KEY));
            this.#vadSensitivity = Number.isFinite(raw)
                ? Math.max(1, Math.min(100, raw))
                : 50;
        } catch {
            this.#vadSensitivity = 50;
        }

        try {
            this.#gainAuto = localStorage.getItem(GAIN_AUTO_KEY) === "1";
        } catch {
            this.#gainAuto = false;
        }
        this.#gainDb = loadSavedGainDb();

        this.#applyTransmitProviders();
        this.#applyVad();
        this.#applyGain();
        this.#wireEnergy();
    }

    /** Wire mic transmit providers (safe to call after audio init). */
    attachAudio() {
        this.#applyTransmitProviders();
        this.#applyVad();
        this.#applyGain();
        this.#wireEnergy();
    }

    #applyTransmitProviders() {
        const audio = this.#getAudio();
        if (!audio) {
            return;
        }
        audio.setTransmitModeProvider(() => this.#transmitMode);
        audio.setPttActiveProvider(() => this.#pttActive);
    }

    #wireEnergy() {
        if (this.#wiredEnergy) {
            return;
        }
        const audio = this.#getAudio();
        if (!audio) {
            return;
        }
        this.#wiredEnergy = true;
        audio.setEnergyCallback((energy) => {
            this.#emit(this.#vadEnergyEvent, energy);
        });
    }

    #applyVad() {
        const {start, stop} = sensitivityToThresholds(this.#vadSensitivity);
        this.#getAudio()?.setVadThreshold(start, stop);
    }

    #applyGain() {
        const db = this.#gainAuto ? 0 : this.#gainDb;
        this.#getAudio()?.setInputGainDb(db);
    }

    #persistTransmitMode() {
        try {
            localStorage.setItem(TRANSMIT_MODE_KEY, this.#transmitMode);
        } catch {
            // ignore
        }
    }

    #persistVad() {
        try {
            localStorage.setItem(VAD_SLIDER_KEY, String(this.#vadSensitivity));
        } catch {
            // ignore
        }
    }

    #persistGain() {
        try {
            localStorage.setItem(GAIN_DB_KEY, String(this.#gainDb));
            localStorage.setItem(GAIN_AUTO_KEY, this.#gainAuto ? "1" : "0");
        } catch {
            // ignore
        }
    }

    /**
     * @param {TransmitMode|string} mode {@link VoiceController.PTT} or {@link VoiceController.VAD}
     */
    setTransmitMode(mode) {
        this.#transmitMode = mode === VoiceController.PTT
            ? VoiceController.PTT
            : VoiceController.VAD;
        this.#persistTransmitMode();
        if (this.#transmitMode !== VoiceController.PTT) {
            this.#pttActive = false;
        }
        this.#applyTransmitProviders();
    }

    /** @returns {TransmitMode} */
    getTransmitMode() {
        return this.#transmitMode;
    }

    /** @returns {boolean} */
    isPttMode() {
        return this.#transmitMode === VoiceController.PTT;
    }

    pttOn() {
        if (this.#transmitMode !== VoiceController.PTT) {
            return;
        }
        this.#pttActive = true;
    }

    pttOff() {
        this.#pttActive = false;
    }

    /** @returns {boolean} */
    isPttActive() {
        return this.#transmitMode === VoiceController.PTT && this.#pttActive;
    }

    /**
     * Numeric mic gain in dB (0…24). Disables auto gain.
     * @param {number} db
     */
    setGain(db) {
        this.#gainAuto = false;
        this.#gainDb = Math.max(0, Math.min(GAIN_MAX_DB, Math.round(Number(db) || 0)));
        this.#persistGain();
        this.#applyGain();
    }

    /** Enable automatic mic gain (0 dB). */
    setGainAuto() {
        this.#gainAuto = true;
        this.#persistGain();
        this.#applyGain();
    }

    /** @returns {boolean} */
    isGainAuto() {
        return this.#gainAuto;
    }

    /** @returns {number} */
    getGainDb() {
        return this.#gainDb;
    }

    /**
     * Toggle mic mute. In PTT mode mute is ignored for transmission (presses win).
     * @returns {boolean} {@code true} if now unmuted, {@code false} if muted
     */
    toggleMute() {
        const audio = this.#getAudio();
        if (!audio) {
            return true;
        }
        const muted = audio.toggleMute();
        return !muted;
    }

    /** @returns {boolean} */
    isMuted() {
        return !!this.#getAudio()?.muted;
    }

    /**
     * @param {number} sensitivity 1…100 (1 = most sensitive)
     */
    setVadSensitivity(sensitivity) {
        this.#vadSensitivity = Math.max(1, Math.min(100, Math.round(Number(sensitivity) || 50)));
        this.#persistVad();
        this.#applyVad();
    }

    /** @returns {number} */
    getVadSensitivity() {
        return this.#vadSensitivity;
    }

    /**
     * Current VAD start threshold (for UI meter marker).
     * @returns {number}
     */
    getVadStartThreshold() {
        return sensitivityToThresholds(this.#vadSensitivity).start;
    }

    // --- Receive volumes (prefs live in receive-volumes module) ---

    getPrefs() {
        return ReceiveVolumes.getPrefs();
    }

    setMaster(percent, options) {
        return ReceiveVolumes.setMaster(percent, options);
    }

    isDeafened() {
        return ReceiveVolumes.isDeafened();
    }

    toggleDeafen() {
        return ReceiveVolumes.toggleDeafen();
    }

    setOther(percent, muted, opts) {
        return ReceiveVolumes.setOther(percent, muted, opts);
    }

    setPlayer(uuid, percent, muted, opts) {
        return ReceiveVolumes.setPlayer(uuid, percent, muted, opts);
    }

    getPlayerPercent(uuid) {
        return ReceiveVolumes.getPlayerPercent(uuid);
    }

    getVolumeRows() {
        return ReceiveVolumes.getVolumeRows();
    }

    isSpeaking(uuid) {
        return ReceiveVolumes.isSpeaking(uuid);
    }
}
