import {hidePlayerIdentity, initPlayerIdentity} from "./player-identity.js";
import {
    DisconnectPolicy,
    Event,
    savedLogin
} from "./svg-api.js";
import {initTheme} from "./theme.js";
import {SvgBuilder} from "./utils/builder.js";
import {SvgLang} from "./utils/lang.js";

// Safety net if the inline cleaner in index.html did not run
try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("_svg")) {
        url.searchParams.delete("_svg");
        const clean = `${url.pathname}${url.search}${url.hash}`;
        history.replaceState(null, "", clean || url.pathname);
    }
} catch {
    // ignore
}

const client = SvgBuilder.fromDocument().build();
await client.load();
SvgLang.applyFromConfig(client.config);

if (client.config.authType !== "password") {
    const tokenOnly = client.config.authType === "token";
    const secretLabel = document.querySelector('label[for="password"]');
    const secretInput = document.getElementById("password");
    const usernameField = document.getElementById("username");
    secretLabel?.setAttribute("svg-lang", tokenOnly ? "codeInput" : "codeOrPasswordInput");
    secretInput?.setAttribute("svg-lang-placeholder", "codePlaceholder");
    secretInput?.removeAttribute("required");
    if (tokenOnly) {
        secretInput?.setAttribute("autocomplete", "one-time-code");
        usernameField?.removeAttribute("required");
        usernameField?.closest(".joinField")?.setAttribute("hidden", "");
    }
    const saved = savedLogin();
    if (saved?.username && usernameField) {
        usernameField.value = saved.username;
    }
}
SvgLang.detectLanguage();
SvgLang.applyBranding();
initTheme(SvgLang.webBranding);
initPlayerIdentity();

const ALERT_AUTO_DISMISS_MS = 60_000;
const alertOverlay = document.getElementById("alertOverlay");
const alertMessage = document.getElementById("alertMessage");
let alertDismissTimer = null;

const pendingJoinSecondsEl = document.getElementById("pendingJoinSeconds");
let pendingJoinCountdownTimer = null;

function stopPendingJoinCountdown() {
    if (pendingJoinCountdownTimer !== null) {
        clearInterval(pendingJoinCountdownTimer);
        pendingJoinCountdownTimer = null;
    }
    document.body.classList.remove("pending-minecraft-join");
}

function startPendingJoinCountdown(joinTimeoutSeconds) {
    stopPendingJoinCountdown();
    document.body.classList.add("pending-minecraft-join");
    let remaining = Number.isFinite(joinTimeoutSeconds)
        ? Math.max(1, Math.floor(joinTimeoutSeconds))
        : (SvgLang.webBranding.joinTimeoutSeconds || 60);
    if (pendingJoinSecondsEl) {
        pendingJoinSecondsEl.textContent = String(remaining);
    }
    pendingJoinCountdownTimer = setInterval(() => {
        remaining -= 1;
        if (pendingJoinSecondsEl) {
            pendingJoinSecondsEl.textContent = String(Math.max(0, remaining));
        }
        if (remaining <= 0) {
            stopPendingJoinCountdown();
        }
    }, 1000);
}

function hideAlertOverlay() {
    if (alertDismissTimer !== null) {
        clearTimeout(alertDismissTimer);
        alertDismissTimer = null;
    }
    alertOverlay.classList.add("dev-hidden");
}

document.getElementById("closeAlertOverlayBtn").addEventListener("click", (_) => {
    hideAlertOverlay();
});

function showAlertOverlay(message) {
    alertMessage.innerText = message;
    alertOverlay.classList.remove("dev-hidden");
    if (alertDismissTimer !== null) {
        clearTimeout(alertDismissTimer);
    }
    alertDismissTimer = setTimeout(() => {
        alertOverlay.classList.add("dev-hidden");
        alertDismissTimer = null;
    }, ALERT_AUTO_DISMISS_MS);
}

// Auto send when enter is pressed
const chatBtn = document.getElementById("chatBtn")
document.getElementById("chatInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
        event.preventDefault();
        chatBtn.click();
    }
});

// Countdown: listen for library connect lifecycle (not UI-emitted events).
client.registerEvent(Event.CLIENT_CONNECTING, (status) => {
    startPendingJoinCountdown(status?.joinTimeoutSeconds);
}, true);

client.registerEvent(Event.CLIENT_CONNECTED, () => {
    stopPendingJoinCountdown();
}, true);

client.registerEvent(Event.CLIENT_DISCONNECTED, () => {
    stopPendingJoinCountdown();
}, true);

client.registerEvent(Event.CLIENT_DISCONNECT, () => {
    stopPendingJoinCountdown();
    document.body.classList.remove("connected");
    hidePlayerIdentity();
}, true);

// Detect connection state to show appropriate section.
client.registerEvent(Event.STATUS_CHANGE, (status) => {
    if (status.waitingForMinecraft) {
        return;
    }

    if (status.connected) {
        document.body.classList.add("connected");
        // Disable join credentials so browsers stop treating chat as a password/username field.
        const username = document.getElementById("username");
        const password = document.getElementById("password");
        if (username) {
            username.disabled = true;
            username.autocomplete = "off";
        }
        if (password) {
            password.disabled = true;
            password.autocomplete = "off";
        }
        const chatInput = document.getElementById("chatInput");
        if (chatInput && chatInput.value === (username?.value || "")) {
            chatInput.value = "";
        }
        return;
    }

    document.body.classList.remove("connected");
    hidePlayerIdentity();
    const username = document.getElementById("username");
    const password = document.getElementById("password");
    if (username) {
        username.disabled = false;
        username.autocomplete = "username";
    }
    if (password) {
        password.disabled = false;
        password.autocomplete = "current-password";
    }

    if (status.code === DisconnectPolicy.OUTDATED || status.reason === "update_required") {
        showAlertOverlay(SvgLang.string("alertOutdatedClient"));
        return;
    }

    if (DisconnectPolicy.FATAL.has(status.code) || status.reason === "fatal") {
        showAlertOverlay(SvgLang.string("alertFatalDisconnect"));
        return;
    }

    if (status.code === DisconnectPolicy.SERVER_SHUTDOWN) {
        showAlertOverlay(`${SvgLang.string("alertServerShutdownPrefix")} ${status.reason}`);
        return;
    }

    if (status.code === DisconnectPolicy.TIMEOUT
        || status.reason === "join_wait_expired") {
        showAlertOverlay(SvgLang.string("alertJoinWaitExpired"));
        return;
    }

    if (DisconnectPolicy.NO_RECONNECT.has(status.code)) {
        showAlertOverlay(SvgLang.string("alertNotReconnecting"));
    }
}, true);

client.registerEvent(Event.MESSAGE, (data) => {
    if (data.type === "json" && (data.packetType === "error" || data.fatalAuthError === true)) {
        const prefix = data.packetType || "Info";
        const detail = data.msg || SvgLang.string("alertUnparseable");
        showAlertOverlay(`${prefix}: ${detail}`);
    }
}, true);

client.registerEvent(Event.LOG, (entry) => {
    const message = entry?.message || String(entry || "");
    if (message) {
        console.info(message);
    }
}, true);

await client.start();

// Language Changer
const langBtn = document.getElementById("langBtn");
const langBtnImg = document.getElementById("langBtnImg");
const langOptionsContainer = document.getElementById("langOptionsContainer");

langBtnImg.src = `images/flags-1x1/${SvgLang.currentLanguage}.svg`;

langBtn.addEventListener("click", (_) => {
    if (langOptionsContainer.childElementCount === 0) {
        // Populate #langOptionsContainer with available languages
        for (const lang of SvgLang.availableLanguages) {
            if (lang === SvgLang.currentLanguage) {
                continue;
            }

            const html =
                `<div class="mcIconButtonStyle">
                        <button class="mcIconButtonStyleInner mcTextStyle2" id="${lang}LangBtn">
                            <img src="images/flags-1x1/${lang}.svg" alt="Change to ${lang}">
                        </button>
                    </div>`;
            langOptionsContainer.insertAdjacentHTML("beforeend", html);

            document.getElementById(`${lang}LangBtn`).addEventListener("click", (_) => {
                SvgLang.changeLanguage(lang, true);

                langBtnImg.src = `images/flags-1x1/${lang}.svg`;
                langOptionsContainer.innerHTML = "";
                langBtn.style.backgroundColor = "var(--color4)";
                langBtnImg.style.filter = "brightness(1.0)";
            });
        }

        langBtn.style.backgroundColor = "var(--color3)";
        langBtnImg.style.filter = "brightness(0.2)";
    } else {
        // Hide available languages
        langOptionsContainer.innerHTML = "";
        langBtn.style.backgroundColor = "var(--color4)";
        langBtnImg.style.filter = "brightness(1.0)";
    }
});
