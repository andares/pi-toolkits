import { defineConfig, devices } from "@playwright/test";

/**
 * Browser regression for the three pages that host the PD editor.
 *
 * jsdom cannot see layout: `scrollHeight` is always 0 and every
 * `getBoundingClientRect()` is zeros, so the things that broke here (a fixed
 * height host whose inner textarea stayed one line, a composer that collapsed
 * into the click target) are invisible to unit tests. They need a real engine.
 *
 * One Chromium project, not three: the library itself is covered on
 * Chromium/Firefox/WebKit in `promptdown`; this suite exists to prove **our**
 * integration (geometry parity, height policy, request bodies), which is
 * engine-independent wiring.
 */
const PORT = Number(process.env.PI_UI_BROWSER_PORT ?? 5299);

export default defineConfig({
	testDir: "tests",
	testMatch: /.*\.spec\.ts$/,
	fullyParallel: false,
	retries: 0,
	reporter: [["list"]],
	use: { baseURL: `http://127.0.0.1:${PORT}` },
	webServer: {
		command: `node tests/mock-server.mjs ${PORT}`,
		url: `http://127.0.0.1:${PORT}/api/state`,
		reuseExistingServer: !process.env.CI,
		timeout: 20_000,
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
