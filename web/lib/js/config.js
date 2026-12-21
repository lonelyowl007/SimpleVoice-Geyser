/**
 * Public web config fetched from {@code svg-web-config.json} (same origin / context path).
 */

/** @typedef {{
 *   defaultLanguage: string|null,
 *   serverName: string,
 *   tagline: string,
 *   joinTimeoutSeconds: number,
 *   defaultTheme: "light"|"dark",
 *   floodgateUsernamePrefix: string,
 *   authType: "password"|"token"|"both"
 * }} SvgWebConfig */

/**
 * @returns {SvgWebConfig}
 */
export function defaultWebConfig() {
    return {
        defaultLanguage: null,
        serverName: "",
        tagline: "",
        joinTimeoutSeconds: 60,
        defaultTheme: "light",
        floodgateUsernamePrefix: ".",
        authType: "password"
    };
}

/**
 * @param {string|URL|Location} [pageLocation]
 * @returns {Promise<SvgWebConfig>}
 */
export async function fetchWebConfig(pageLocation) {
    const config = defaultWebConfig();
    try {
        const base = pageLocation
            ? String(pageLocation.href || pageLocation)
            : (typeof window !== "undefined" ? window.location.href : "http://localhost/");
        const url = new URL("svg-web-config.json", base);
        const response = await fetch(url.href, {cache: "no-store"});
        if (!response.ok) {
            return config;
        }
        const data = await response.json();
        if (typeof data.defaultLanguage === "string" && data.defaultLanguage.trim()) {
            config.defaultLanguage = data.defaultLanguage.trim().toLowerCase().slice(0, 2);
        }
        if (typeof data.serverName === "string" && data.serverName.trim()) {
            config.serverName = data.serverName.trim();
        }
        if (typeof data.tagline === "string") {
            config.tagline = data.tagline.trim();
        }
        if (Number.isFinite(data.joinTimeoutSeconds)) {
            config.joinTimeoutSeconds = Math.max(1, Math.floor(Number(data.joinTimeoutSeconds)));
        }
        if (typeof data.defaultTheme === "string") {
            const theme = data.defaultTheme.trim().toLowerCase();
            config.defaultTheme = theme === "light" || theme === "dark" ? theme : "light";
        }
        if (typeof data.floodgateUsernamePrefix === "string") {
            config.floodgateUsernamePrefix = data.floodgateUsernamePrefix;
        }
        config.authType = ["token", "both"].includes(data.authType) ? data.authType : "password";
    } catch {
        // Defaults on network / parse failure.
    }
    return config;
}
