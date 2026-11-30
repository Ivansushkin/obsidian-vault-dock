import type { Menu } from "obsidian";

/** Add a noninteractive caption with the compact styling used by Obsidian. */
export function addMenuHeading(
	menu: Pick<Menu, "addItem">,
	document: Document,
	title: string,
): void {
	const fragment = document.createDocumentFragment();
	const caption = document.createElement("span");
	caption.className = "vault-dock-menu-heading";
	caption.textContent = title;
	fragment.append(caption);
	menu.addItem((item) => item.setTitle(fragment).setIsLabel(true));
}
