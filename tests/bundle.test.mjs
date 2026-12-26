import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

test("the built entry point loads with the Obsidian API as an external dependency", () => {
	class Plugin {}
	class Modal {}
	class PluginSettingTab {}
	const module = { exports: {} };
	runInNewContext(readFileSync("build/main.js", "utf8"), {
		module,
		exports: module.exports,
		require(id) {
			assert.equal(id, "obsidian");
			return { Plugin, Modal, PluginSettingTab };
		},
	});
	assert.ok(module.exports.default.prototype instanceof Plugin);
});

test("the bundle ships the matching mobile-compatible manifest and stylesheet", () => {
	const pkg = JSON.parse(readFileSync("package.json", "utf8"));
	const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
	assert.equal(manifest.version, pkg.version);
	assert.equal(manifest.isDesktopOnly, false);
	for (const asset of ["manifest.json", "styles.css"]) {
		assert.deepEqual(readFileSync(`build/${asset}`), readFileSync(asset));
	}
});

test("the installed bundle contains eight distinct WebP presets", () => {
	const bundle = readFileSync("build/main.js", "utf8");
	const sources = new Set(
		Array.from(
			bundle.matchAll(/data:image\/webp;base64,([\w+/=]+)/gu),
			(match) => match[1],
		),
	);
	assert.equal(sources.size, 8);
	for (const source of sources) {
		const image = Buffer.from(source, "base64");
		assert.equal(image.toString("ascii", 0, 4), "RIFF");
		assert.equal(image.toString("ascii", 8, 16), "WEBPVP8L");
	}
});

test("the mobile bundle uses the native vault list and ignores old manual entries", async () => {
	const saved = [];
	const notices = [];
	const target = { vaultName: "Работа & заметки #2", name: "Test vault" };
	const win = {
		get electron() {
			throw new Error("The mobile branch accessed Electron");
		},
	};
	const buttons = [];
	const nativeSwitches = [];
	const sidebarDocument = { defaultView: { Event: class extends Event {} } };
	const native = {
		ownerDocument: sidebarDocument,
		isConnected: true,
		options: [],
		value: "documents/Notes",
		contains(node) {
			return node === this;
		},
		dispatchEvent(event) {
			assert.ok(event instanceof this.ownerDocument.defaultView.Event);
			assert.equal(event.type, "change");
			nativeSwitches.push(this.value);
		},
	};
	let currentSwitcher = null;
	const observed = new Map();
	class MutationObserver {
		constructor(callback) {
			this.callback = callback;
		}
		observe(target) {
			observed.set(target, this.callback);
		}
		disconnect() {
			for (const [node, callback] of observed) {
				if (callback === this.callback) {
					observed.delete(node);
				}
			}
		}
	}
	let ambiguous = false;
	const createHeader = () => ({
		after(dock) {
			dock.ownerDocument = sidebarDocument;
			this.nextElementSibling = dock;
		},
		querySelectorAll: () =>
			ambiguous ? [native, native] : [currentSwitcher].filter(Boolean),
	});
	let header = createHeader();
	const inner = { querySelector: () => header };
	const drawer = { querySelector: () => inner };
	const leftSplit = {};
	let attached = true;
	let layoutChange;
	const element = (parent) => ({
		isConnected: true,
		contains: (node) => buttons.includes(node),
		classList: { toggle() {} },
		style: { setProperty() {} },
		addClass() {},
		setAttribute() {},
		createDiv: () => element(),
		createSpan: () => element(),
		createEl(tag, options) {
			const child = element(this);
			if (tag === "button") {
				child.label = options.attr["aria-label"];
				buttons.push(child);
			}
			return child;
		},
		addEventListener(type, listener) {
			if (type === "click") {
				this.click = listener;
			}
		},
		replaceChildren() {
			for (let index = buttons.length - 1; index >= 0; index--) {
				if (buttons[index].parent === this) {
					buttons.splice(index, 1);
				}
			}
		},
		remove() {
			if (header.nextElementSibling === this) {
				delete header.nextElementSibling;
			}
		},
		parent,
	});
	class Plugin {
		app = {
			workspace: {
				containerEl: { ownerDocument: { defaultView: win } },
				leftSplit,
				iterateAllLeaves(visit) {
					visit({ getRoot: () => ({}) });
					visit({
						getRoot: () => leftSplit,
						view: { containerEl: { isConnected: false } },
					});
					if (attached) {
						visit({
							getRoot: () => leftSplit,
							view: {
								containerEl: {
									isConnected: true,
									closest: () => drawer,
								},
							},
						});
					}
				},
				onLayoutReady: (mount) => mount(),
				on(type, callback) {
					layoutChange = callback;
					assert.equal(type, "layout-change");
				},
			},
		};
		loadData() {
			return Promise.resolve({
				targets: [target],
				language: "en",
				tileScale: 115,
			});
		}
		saveData(data) {
			saved.push(data);
			return Promise.resolve();
		}
		addSettingTab(tab) {
			this.tab = tab;
		}
		register(dispose) {
			this.dispose = dispose;
		}
		registerEvent() {}
	}
	class PluginSettingTab {
		update() {}
	}
	const module = { exports: {} };
	runInNewContext(readFileSync("build/main.js", "utf8"), {
		module,
		exports: module.exports,
		createDiv: (className) => ({ ...element(), className }),
		Event,
		MutationObserver,
		require(id) {
			assert.equal(id, "obsidian");
			return {
				Plugin,
				PluginSettingTab,
				Modal: class {},
				Notice: class {
					constructor(message) {
						notices.push(message);
					}
				},
				Platform: { isMobileApp: true },
				getLanguage: () => "en",
			};
		},
	});
	const plugin = new module.exports.default();
	await plugin.onload();
	assert.deepEqual(notices, []);
	assert.equal(header.nextElementSibling.ownerDocument, sidebarDocument);
	assert.equal(
		header.nextElementSibling.className,
		"vault-dock vault-dock-mobile",
	);
	assert.equal(header.nextElementSibling.hidden, true);
	assert.equal(buttons.length, 0);
	assert.deepEqual(
		Array.from(
			plugin.tab.getSettingDefinitions(),
			({ control }) => control?.key,
		),
		["language", "hideLabels", "tileScale"],
	);

	const observeStructure = observed.get(header);
	assert.equal(typeof observeStructure, "function");
	currentSwitcher = native;
	observeStructure([{ target: header }]);
	assert.equal(header.nextElementSibling.hidden, true);
	native.options.push(
		{ value: "documents/Notes", text: "Notes" },
		{ value: "icloud/Notes", text: "Notes" },
		{ value: "manage-vaults", text: "Manage vaults…" },
	);
	const onOptionsChanged = () => observeStructure([{ target: native }]);
	onOptionsChanged();
	assert.equal(header.nextElementSibling.hidden, false);
	assert.equal(buttons.length, 2);
	assert.deepEqual(
		buttons.map(({ label }) => label),
		["Notes (documents)", "Notes (icloud)"],
	);
	buttons[0].click();
	assert.deepEqual(nativeSwitches, []);
	buttons[1].click();
	assert.deepEqual(nativeSwitches, ["icloud/Notes"]);
	const staleButton = buttons[0];
	native.disabled = true;
	onOptionsChanged();
	assert.equal(header.nextElementSibling.hidden, true);
	native.disabled = false;
	onOptionsChanged();
	staleButton.click();
	assert.deepEqual(nativeSwitches, ["icloud/Notes"]);
	native.options.unshift({ value: "icloud/Notes", text: "Duplicate" });
	onOptionsChanged();
	assert.equal(header.nextElementSibling.hidden, true);
	native.options.shift();
	onOptionsChanged();
	assert.equal(buttons.length, 2);
	ambiguous = true;
	observeStructure([{ target: header }]);
	assert.equal(header.nextElementSibling.hidden, true);
	ambiguous = false;
	observeStructure([{ target: header }]);
	assert.equal(buttons.length, 2);
	native.options = [];
	onOptionsChanged();
	assert.equal(header.nextElementSibling.hidden, true);
	assert.equal(buttons.length, 0);
	assert.equal(plugin.tab.getControlValue("mode"), undefined);
	await plugin.tab.setControlValue("hideLabels", true);
	assert.equal(saved.length, 1);
	assert.equal(saved[0].hideLabels, true);
	assert.equal(saved[0].language, "en");
	assert.equal(saved[0].tileScale, 115);
	assert.equal(Object.hasOwn(saved[0], "targets"), false);

	native.isConnected = false;
	currentSwitcher = {
		...native,
		isConnected: true,
		options: [
			{ value: "documents/Other", text: "Other" },
			{ value: "manage-vaults", text: "Manage vaults…" },
		],
	};
	observeStructure([{ target: header }]);
	assert.deepEqual(
		buttons.map(({ label }) => label),
		["Other"],
	);
	buttons[0].click();
	assert.deepEqual(nativeSwitches, ["icloud/Notes", "documents/Other"]);
	const removed = currentSwitcher;
	currentSwitcher = null;
	removed.isConnected = false;
	observeStructure([{ target: header }]);
	assert.equal(header.nextElementSibling.hidden, true);
	assert.equal(buttons.length, 0);
	const oldHeader = header;
	header = createHeader();
	currentSwitcher = native;
	native.isConnected = true;
	native.options = removed.options;
	observeStructure([{ target: inner }]);
	assert.equal(observed.has(oldHeader), false);
	assert.equal(header.nextElementSibling.hidden, false);
	assert.equal(buttons.length, 1);
	const dock = header.nextElementSibling;
	dock.remove();
	observed.get(inner)([{ target: inner }]);
	assert.equal(header.nextElementSibling, dock);
	const beforeReplacement = buttons[0];
	currentSwitcher = { ...native };
	beforeReplacement.click();
	assert.deepEqual(nativeSwitches, ["icloud/Notes", "documents/Other"]);
	attached = false;
	layoutChange();
	assert.equal(header.nextElementSibling, undefined);
	assert.equal(observed.size, 0);
	attached = true;
	layoutChange();
	assert.equal(header.nextElementSibling, dock);
	assert.equal(buttons.length, 1);
	plugin.dispose();
	assert.equal(header.nextElementSibling, undefined);
	assert.equal(observed.size, 0);
});
