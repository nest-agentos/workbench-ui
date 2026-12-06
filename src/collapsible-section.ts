export interface CollapsibleSectionOptions {
    title: string;
    iconHTML?: string;
    expanded?: boolean;
    count?: number;
    attentionCount?: number;
    className?: string;
    onToggle?(expanded: boolean): void;
}

/** Collapsible sidebar section with an optional icon, attention badge, item count, and toggle button. */
export class CollapsibleSection {
    readonly element = document.createElement('section');
    readonly toggleButton = document.createElement('button');
    readonly body = document.createElement('div');
    private readonly titleEl = document.createElement('span');
    private readonly attentionEl = document.createElement('span');
    private readonly countEl = document.createElement('span');
    private readonly caretEl = document.createElement('span');
    private isExpanded: boolean;

    constructor(private readonly options: CollapsibleSectionOptions) {
        this.isExpanded = options.expanded ?? false;
        this.element.className = options.className ? `workbench-collapsible ${options.className}` : 'workbench-collapsible';
        this.toggleButton.type = 'button';
        this.toggleButton.className = 'workbench-collapsible__header';
        if (options.iconHTML) {
            const icon = document.createElement('span');
            icon.className = 'workbench-icon workbench-collapsible__icon';
            icon.setAttribute('aria-hidden', 'true');
            icon.innerHTML = options.iconHTML;
            this.toggleButton.append(icon);
        }
        this.titleEl.className = 'workbench-collapsible__title';
        this.titleEl.textContent = options.title;
        this.attentionEl.className = 'workbench-collapsible__attention';
        this.countEl.className = 'workbench-collapsible__count';
        this.caretEl.className = 'workbench-collapsible__caret';
        this.caretEl.setAttribute('aria-hidden', 'true');
        this.caretEl.textContent = '▾';
        this.toggleButton.append(this.titleEl, this.attentionEl, this.countEl, this.caretEl);
        this.body.className = 'workbench-collapsible__body';
        this.element.append(this.toggleButton, this.body);
        this.toggleButton.addEventListener('click', () => this.setExpanded(!this.isExpanded, true));
        this.setAttentionCount(options.attentionCount);
        this.setCount(options.count);
        this.applyState();
    }

    get expanded(): boolean { return this.isExpanded; }

    setExpanded(expanded: boolean, notify = false): void {
        if (expanded === this.isExpanded) return;
        this.isExpanded = expanded;
        this.applyState();
        if (notify) this.options.onToggle?.(this.isExpanded);
    }

    setCount(count?: number): void {
        const visible = typeof count === 'number' && count > 0;
        this.countEl.hidden = !visible;
        this.countEl.textContent = visible ? String(count) : '';
    }

    setAttentionCount(count?: number): void {
        const visible = typeof count === 'number' && count > 0;
        this.attentionEl.hidden = !visible;
        this.attentionEl.textContent = visible ? String(count) : '';
    }

    setTitle(title: string): void {
        this.titleEl.textContent = title;
    }

    setVisible(visible: boolean): void {
        this.element.hidden = !visible;
    }

    destroy(): void {
        this.element.remove();
    }

    private applyState(): void {
        this.element.classList.toggle('is-expanded', this.isExpanded);
        this.toggleButton.setAttribute('aria-expanded', String(this.isExpanded));
        this.body.hidden = !this.isExpanded;
    }
}
