import type { Menu } from "obsidian";
import type { Translate } from "./i18n";
import { addMenuHeading } from "./menu-heading";
import {
	SWITCHING_MODES,
	switchingModeLabels,
	type SwitchingMode,
} from "./switching-mode";

export type SwitchingModeMenuActions = {
	readMode: () => SwitchingMode | undefined;
	setMode: (mode: SwitchingMode) => void;
};

/** Add the same switching mode choices to the dock and native vault menus. */
export function addSwitchingModeSection(
	menu: Pick<Menu, "addSeparator" | "addItem">,
	document: Document,
	t: Translate,
	{ readMode, setMode }: SwitchingModeMenuActions,
): void {
	const currentMode = readMode();
	if (currentMode === undefined) {
		return;
	}
	menu.addSeparator();
	addMenuHeading(menu, document, t("switchingMode"));
	const labels = switchingModeLabels(t);
	for (const mode of SWITCHING_MODES) {
		menu.addItem((item) =>
			item
				.setTitle(labels[mode])
				.setChecked(mode === currentMode)
				.onClick(() => {
					const latestMode = readMode();
					if (latestMode !== undefined && latestMode !== mode) {
						setMode(mode);
					}
				}),
		);
	}
}
