import type { Workspace } from "obsidian";

const MANAGE_VAULTS = "manage-vaults";

/** Follow an attached left leaf even when Obsidian hosts the drawer in another document. */
function findLeftDrawer(workspace: Workspace): Element | null {
	let drawer: Element | null = null;
	workspace.iterateAllLeaves((leaf) => {
		if (drawer || leaf.getRoot() !== workspace.leftSplit) {
			return;
		}
		const view = leaf.view.containerEl;
		if (view.isConnected) {
			drawer = view.closest(".workspace-drawer.mod-left");
		}
	});
	return drawer;
}

/** Keep partial anchors so a late header or picker can be observed locally. */
export function getMobileDrawer(workspace: Workspace) {
	const drawer = findLeftDrawer(workspace);
	const inner = drawer?.querySelector(":scope > .workspace-drawer-inner");
	const header = inner?.querySelector(":scope > .workspace-drawer-header");
	const pickers = header?.querySelectorAll<HTMLSelectElement>(
		".workspace-drawer-header-switcher > select",
	);
	const switcher = pickers?.length === 1 ? pickers[0] : undefined;
	return { drawer, inner, header, switcher };
}

/** Watch only structural children and the native header, never the file list or dock. */
export function observeMobileDrawer(
	{ drawer, inner, header }: ReturnType<typeof getMobileDrawer>,
	sync: MutationCallback,
): MutationObserver | undefined {
	if (!drawer) {
		return;
	}
	const observer = new MutationObserver(sync);
	observer.observe(drawer, { childList: true });
	if (inner) {
		observer.observe(inner, { childList: true });
	}
	if (header) {
		observer.observe(header, {
			childList: true,
			subtree: true,
			characterData: true,
			attributes: true,
			attributeFilter: ["disabled", "label", "selected", "value"],
		});
	}
	return observer;
}

/** Read the picker after Obsidian appends its final management option. */
function readVaultOptions(
	switcher: HTMLSelectElement | undefined,
): HTMLOptionElement[] {
	if (!switcher?.isConnected || switcher.disabled) {
		return [];
	}
	const options = Array.from(switcher.options);
	if (
		options.at(-1)?.value !== MANAGE_VAULTS ||
		new Set(options.map(({ value }) => value)).size !== options.length
	) {
		return [];
	}
	return options.filter(
		({ value, text, disabled }) =>
			value && value !== MANAGE_VAULTS && text && !disabled,
	);
}

/** Keep native labels and identify duplicate names by their folder location. */
export function readMobileVaults(
	switcher: HTMLSelectElement | undefined,
): { id: string; name: string; path?: string }[] {
	const options = readVaultOptions(switcher);
	const parent = (value: string) => value.split("/").at(-2) || value;
	return options.map(({ value, text }) => {
		const duplicates = options.filter(
			(option) => option.value !== value && option.text === text,
		);
		if (duplicates.length === 0) {
			return { id: value, name: text };
		}
		const folder = parent(value);
		const qualifier = duplicates.some(
			(option) => parent(option.value) === folder,
		)
			? value
			: folder;
		return { id: value, name: `${text} (${qualifier})`, path: value };
	});
}

/** Let the native picker open the exact location, including same-name vaults. */
export function openMobileVault(
	switcher: HTMLSelectElement,
	location: string,
): boolean {
	if (!readVaultOptions(switcher).some(({ value }) => value === location)) {
		return false;
	}
	if (switcher.value === location) {
		return true;
	}
	const win = switcher.ownerDocument.defaultView;
	if (!win) {
		return false;
	}
	switcher.value = location;
	switcher.dispatchEvent(new win.Event("change", { bubbles: true }));
	return true;
}
