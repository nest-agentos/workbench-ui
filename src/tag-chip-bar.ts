export type TagChipStatus = 'attention' | 'running' | 'failed';

export interface TagChipItem {
    id: string;
    label: string;
    count?: number;
    pinned?: boolean;
    system?: boolean;
    status?: TagChipStatus;
    title?: string;
}

export interface TagChipBarOptions {
    label: string;
    className?: string;
    maxVisible?: number;
    moreLabel?(hiddenCount: number): string;
    lessLabel?: string;
    onSelect(id: string): void;
    onContextMenu?(item: TagChipItem, event: MouseEvent): void;
}

/** Compact wrap-friendly tag chip bar with attention dots, counts, and overflow toggle. */
export class TagChipBar {
    readonly element = document.createElement('div');
    private readonly list = document.createElement('div');
    private readonly moreButton = document.createElement('button');
    private items: TagChipItem[] = [];
    private selected = new Set<string>();
    private expanded = false;

    constructor(private readonly options: TagChipBarOptions) {
        this.element.className = options.className ? `workbench-tag-chips ${options.className}` : 'workbench-tag-chips';
        this.list.className = 'workbench-tag-chips__list';
        this.list.setAttribute('role', 'group');
        this.list.setAttribute('aria-label', options.label);
        this.moreButton.type = 'button';
        this.moreButton.className = 'workbench-tag-chips__more';
        this.moreButton.hidden = true;
        this.moreButton.addEventListener('click', () => {
            this.expanded = !this.expanded;
            this.render();
        });
        this.element.append(this.list, this.moreButton);
    }

    update(items: readonly TagChipItem[], selected: readonly string[] = []): void {
        this.items = [...items];
        this.selected = new Set(selected);
        this.render();
    }

    setVisible(visible: boolean): void {
        this.element.hidden = !visible;
    }

    destroy(): void {
        this.element.remove();
    }

    private render(): void {
        this.list.replaceChildren();
        const limit = this.options.maxVisible ?? 0;
        const visibleItems = limit > 0 && !this.expanded ? this.visibleSlice(limit) : this.items;
        const hiddenCount = this.items.length - visibleItems.length;
        for (const item of visibleItems) this.list.append(this.createChip(item));
        this.updateMoreButton(hiddenCount, limit);
    }

    private visibleSlice(limit: number): TagChipItem[] {
        const kept = this.items.slice(0, limit);
        const keptIds = new Set(kept.map(item => item.id));
        for (const item of this.items.slice(limit)) {
            if (this.selected.has(item.id) && !keptIds.has(item.id)) kept.push(item);
        }
        return kept;
    }

    private updateMoreButton(hiddenCount: number, limit: number): void {
        const showMore = limit > 0 && (hiddenCount > 0 || (this.expanded && this.items.length > limit));
        this.moreButton.hidden = !showMore;
        if (!showMore) return;
        this.moreButton.textContent = this.expanded
            ? (this.options.lessLabel ?? '−')
            : (this.options.moreLabel?.(hiddenCount) ?? `+${hiddenCount}`);
        this.moreButton.setAttribute('aria-expanded', String(this.expanded));
    }

    private createChip(item: TagChipItem): HTMLButtonElement {
        const active = this.selected.has(item.id);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'workbench-tag-chip';
        button.dataset.tagId = item.id;
        if (item.system) button.dataset.tagSystem = 'true';
        if (item.pinned) button.dataset.tagPinned = 'true';
        if (item.status) button.dataset.tagStatus = item.status;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
        button.title = item.title ?? item.label;
        this.populateChip(button, item);
        button.addEventListener('click', () => this.options.onSelect(item.id));
        button.addEventListener('keydown', event => this.onKeyDown(event, button));
        if (this.options.onContextMenu) {
            button.addEventListener('contextmenu', event => {
                event.preventDefault();
                this.options.onContextMenu?.(item, event);
            });
        }
        return button;
    }

    private populateChip(button: HTMLButtonElement, item: TagChipItem): void {
        if (item.status) {
            const dot = document.createElement('span');
            dot.className = `workbench-tag-chip__dot workbench-tag-chip__dot--${item.status}`;
            dot.setAttribute('aria-hidden', 'true');
            button.append(dot);
        }
        const label = document.createElement('span');
        label.className = 'workbench-tag-chip__label';
        label.textContent = item.label;
        button.append(label);
        if (typeof item.count === 'number') {
            const count = document.createElement('span');
            count.className = 'workbench-tag-chip__count';
            count.textContent = String(item.count);
            button.append(count);
        }
    }

    private onKeyDown(event: KeyboardEvent, current: HTMLButtonElement): void {
        const buttons = [...this.list.querySelectorAll<HTMLButtonElement>('button.workbench-tag-chip')];
        const index = buttons.indexOf(current);
        if (index < 0 || buttons.length <= 1) return;
        const nextIndex = event.key === 'Home' ? 0
            : event.key === 'End' ? buttons.length - 1
            : event.key === 'ArrowRight' ? (index + 1) % buttons.length
            : event.key === 'ArrowLeft' ? (index + buttons.length - 1) % buttons.length : -1;
        if (nextIndex < 0) return;
        event.preventDefault();
        buttons[nextIndex]?.focus();
    }
}
