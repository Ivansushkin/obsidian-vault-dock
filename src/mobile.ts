import { getLanguage, Notice, type Plugin } from "obsidian";
import { getMessages, type Translate } from "./i18n";
import {
	type MobileSettings,
	MobileSettingsTab,
	readMobileSettings,
} from "./mobile-settings";
import {
	getMobileDrawer,
	observeMobileDrawer,
	openMobileVault,
	readMobileVaults,
} from "./mobile-vault-switcher";
import { createTile, showInitials } from "./tile";
import { DEFAULT_TILE_SCALE } from "./tile-scale";

/** Mount the mobile dock and use Obsidian's native vault navigation. */
export async function startMobileDock(plugin: Plugin): Promise<void> {
	const { workspace } = plugin.app;
	let disposed = false;
	const dock = createDiv("vault-dock vault-dock-mobile");
	const row = dock.createDiv("vault-dock-tiles");
	row.setAttribute("role", "group");
	let anchors: ReturnType<typeof getMobileDrawer> | undefined;
	let observer: MutationObserver | undefined;
	plugin.register(() => {
		disposed = true;
		observer?.disconnect();
		anchors = undefined;
		dock.remove();
	});

	let settings: MobileSettings;
	try {
		settings = readMobileSettings(await plugin.loadData());
	} catch {
		if (!disposed) {
			new Notice(
				getMessages("system", getLanguage()).settingsUnavailable,
			);
		}
		return;
	}
	if (disposed) {
		return;
	}

	const t: Translate = (key) =>
		getMessages(settings.language, getLanguage())[key];
	const render = () => {
		const native = anchors?.switcher;
		const vaults = readMobileVaults(native);
		const select = (id: string) => {
			if (
				!native ||
				native !== anchors?.switcher ||
				native !== getMobileDrawer(workspace).switcher ||
				!openMobileVault(native, id)
			) {
				new Notice(t("mobileSwitchFailed"));
			}
		};
		row.setAttribute("aria-label", t("vaults"));
		row.classList.toggle("vault-dock-hide-labels", settings.hideLabels);
		dock.style.setProperty(
			"--vault-switcher-tile-scale",
			String((settings.tileScale / DEFAULT_TILE_SCALE) * 1.25),
		);
		const scrollLeft = row.scrollLeft;
		dock.hidden = vaults.length === 0;
		row.replaceChildren();
		for (const vault of vaults) {
			const { tile, picture } = createTile(row, vault, (id) => {
				if (!disposed && tile.isConnected && row.contains(tile)) {
					select(id);
				}
			});
			if (vault.id === native?.value) {
				tile.setAttribute("aria-current", "true");
			}
			showInitials(picture, vault.name);
		}
		row.scrollLeft = scrollLeft;
	};

	let pending = Promise.resolve();
	const settingsTab = new MobileSettingsTab(
		plugin,
		() => settings,
		(change) => {
			pending = pending.then(async () => {
				if (disposed) {
					return;
				}
				const next = change(settings);
				try {
					await plugin.saveData(next);
				} catch {
					if (!disposed) {
						new Notice(t("saveSettingsFailed"));
						settingsTab.update();
					}
					return;
				}
				const languageChanged = next.language !== settings.language;
				settings = next;
				if (!disposed) {
					render();
					if (languageChanged) {
						settingsTab.update();
					}
				}
			});
			return pending;
		},
		t,
	);
	plugin.addSettingTab(settingsTab);
	render();
	workspace.onLayoutReady(() => {
		if (disposed) {
			return;
		}
		const sync = (records: MutationRecord[] = []) => {
			if (disposed) {
				return;
			}
			const previous = anchors;
			anchors = getMobileDrawer(workspace);
			const { drawer, inner, header, switcher } = anchors;
			if (
				drawer !== previous?.drawer ||
				inner !== previous?.inner ||
				header !== previous?.header
			) {
				observer?.disconnect();
				observer = observeMobileDrawer(anchors, sync);
			}
			if (!header) {
				dock.remove();
			} else if (header.nextElementSibling !== dock) {
				header.after(dock);
			}
			if (
				header !== previous?.header ||
				switcher !== previous?.switcher ||
				records.some(({ target }) => switcher?.contains(target))
			) {
				render();
			}
		};
		sync();
		plugin.registerEvent(workspace.on("layout-change", () => sync()));
	});
}
