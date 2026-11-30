import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import test from "node:test";

const bundle = buildSync({
	entryPoints: ["src/desktop.ts"],
	bundle: true,
	write: false,
	format: "esm",
}).outputFiles[0].text;
const desktop = await import(
	`data:text/javascript,${encodeURIComponent(bundle)}`
);

test("dock actions invoke Obsidian's vault chooser and settings with their owners", () => {
	const opened = [];
	const app = {
		openVaultChooser() {
			assert.equal(this, app);
			opened.push("chooser");
		},
		setting: {
			open() {
				assert.equal(this, app.setting);
				opened.push("settings");
			},
		},
	};

	assert.equal(typeof desktop.getNativeDockActions, "function");
	const actions = desktop.getNativeDockActions(app);
	actions.manageVaults();
	actions.openSettings();
	assert.deepEqual(opened, ["chooser", "settings"]);
});

test("the dock can use either native action when the other is unavailable", () => {
	const open = () => {};
	const cases = [
		[{ setting: { open } }, "undefined", "function"],
		[{ openVaultChooser: open, setting: {} }, "function", "undefined"],
		[{}, "undefined", "undefined"],
	];
	for (const [app, manageVaultsType, openSettingsType] of cases) {
		assert.equal(typeof desktop.getNativeDockActions, "function");
		const actions = desktop.getNativeDockActions(app);
		assert.equal(typeof actions.manageVaults, manageVaultsType);
		assert.equal(typeof actions.openSettings, openSettingsType);
	}
});
