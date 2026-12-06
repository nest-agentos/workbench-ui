export type TagSelectionState = 'checked' | 'partial' | 'unchecked';

export interface PartialTagInfo {
    tag: string;
    count: number;
    total: number;
}

export interface TagEditorDelta {
    /** Final fully-checked tags (compatible with single-item save). */
    selected: string[];
    /** Tags newly promoted to checked (apply to all items). */
    add: string[];
    /** Tags explicitly cleared from checked/partial (remove from all items). */
    remove: string[];
}

export interface TagEditorLabels {
    title: string;
    placeholder: string;
    systemTagsLabel: string;
    selectedTagsLabel: string;
    suggestionsLabel: string;
    createLabel(tag: string): string;
    emptySuggestions: string;
    save: string;
    cancel: string;
    removeTag(tag: string): string;
    partialHint?: string;
}

export interface TagEditorPopoverOptions {
    resourceTitle: string;
    systemTags?: readonly string[];
    /** Tags present on all selected items. */
    selectedTags: readonly string[];
    /** Optional tags present on only a subset of selected items (bulk edit tri-state). */
    partialTags?: readonly PartialTagInfo[];
    availableTags: readonly string[];
    labels: TagEditorLabels;
    onSave(tags: string[], delta: TagEditorDelta): Promise<void> | void;
    onClose?(): void;
}

function normalizeTag(raw: string): string {
    return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 32);
}

/** Lightweight modal popover for single or tri-state bulk tag editing. */
export class TagEditorPopover {
    readonly overlay = document.createElement('div');
    private readonly dialog = document.createElement('div');
    private readonly input = document.createElement('input');
    private readonly selectedEl = document.createElement('div');
    private readonly suggestionsEl = document.createElement('div');
    private readonly saveButton = document.createElement('button');
    private readonly states = new Map<string, {label: string; state: TagSelectionState; count?: number; total?: number}>();
    private readonly initialStates = new Map<string, TagSelectionState>();
    private readonly abort = new AbortController();
    private saving = false;

    constructor(private readonly options: TagEditorPopoverOptions) {
        for (const tag of options.selectedTags) this.seed(tag, 'checked');
        for (const entry of options.partialTags ?? []) this.seed(entry.tag, 'partial', entry.count, entry.total);
        for (const tag of options.availableTags) this.seed(tag, 'unchecked');
        this.build();
        this.render();
    }

    open(host: HTMLElement = document.body): void {
        host.append(this.overlay);
        this.input.focus();
    }

    close(): void {
        this.abort.abort();
        this.overlay.remove();
        this.options.onClose?.();
    }

    private seed(raw: string, state: TagSelectionState, count?: number, total?: number): void {
        const label = normalizeTag(raw);
        if (!label) return;
        const key = label.toLowerCase();
        if (this.states.has(key)) return;
        this.states.set(key, {label, state, count, total});
        this.initialStates.set(key, state);
    }

    private build(): void {
        this.overlay.className = 'workbench-tag-editor-overlay';
        this.dialog.className = 'workbench-tag-editor';
        this.dialog.setAttribute('role', 'dialog');
        this.dialog.setAttribute('aria-modal', 'true');
        this.dialog.setAttribute('aria-label', this.options.labels.title);
        const header = this.buildHeader();
        const systemSection = this.buildSystemSection();
        this.selectedEl.className = 'workbench-tag-editor__selected';
        this.selectedEl.setAttribute('aria-label', this.options.labels.selectedTagsLabel);
        this.input.type = 'search';
        this.input.className = 'workbench-tag-editor__input';
        this.input.placeholder = this.options.labels.placeholder;
        this.input.addEventListener('input', () => this.renderSuggestions(), {signal: this.abort.signal});
        this.input.addEventListener('keydown', event => this.onInputKeyDown(event), {signal: this.abort.signal});
        this.suggestionsEl.className = 'workbench-tag-editor__suggestions';
        this.suggestionsEl.setAttribute('aria-label', this.options.labels.suggestionsLabel);
        const hint = this.buildHint();
        const footer = this.buildFooter();
        this.dialog.append(header, ...(systemSection ? [systemSection] : []), this.selectedEl, this.input, this.suggestionsEl, ...(hint ? [hint] : []), footer);
        this.overlay.append(this.dialog);
        this.overlay.addEventListener('click', event => { if (event.target === this.overlay) this.close(); }, {signal: this.abort.signal});
        this.overlay.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); this.close(); } }, {signal: this.abort.signal});
    }

    private buildHeader(): HTMLElement {
        const header = document.createElement('div');
        header.className = 'workbench-tag-editor__header';
        const title = document.createElement('strong');
        title.className = 'workbench-tag-editor__title';
        title.textContent = this.options.labels.title;
        const subtitle = document.createElement('span');
        subtitle.className = 'workbench-tag-editor__resource';
        subtitle.textContent = this.options.resourceTitle;
        header.append(title, subtitle);
        return header;
    }

    private buildSystemSection(): HTMLElement | undefined {
        const tags = this.options.systemTags?.filter(Boolean) ?? [];
        if (!tags.length) return undefined;
        const row = document.createElement('div');
        row.className = 'workbench-tag-editor__system';
        const label = document.createElement('span');
        label.className = 'workbench-tag-editor__label';
        label.textContent = this.options.labels.systemTagsLabel;
        row.append(label);
        for (const tag of tags) {
            const pill = document.createElement('span');
            pill.className = 'workbench-tag-editor__pill workbench-tag-editor__pill--system';
            pill.textContent = tag;
            row.append(pill);
        }
        return row;
    }

    private buildHint(): HTMLElement | undefined {
        if (!this.options.partialTags?.length || !this.options.labels.partialHint) return undefined;
        const hint = document.createElement('p');
        hint.className = 'workbench-tag-editor__hint';
        hint.textContent = this.options.labels.partialHint;
        return hint;
    }

    private buildFooter(): HTMLElement {
        const footer = document.createElement('div');
        footer.className = 'workbench-tag-editor__footer';
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'workbench-tag-editor__button';
        cancel.textContent = this.options.labels.cancel;
        cancel.addEventListener('click', () => this.close(), {signal: this.abort.signal});
        this.saveButton.type = 'button';
        this.saveButton.className = 'workbench-tag-editor__button workbench-tag-editor__button--primary';
        this.saveButton.textContent = this.options.labels.save;
        this.saveButton.addEventListener('click', () => { void this.commit(); }, {signal: this.abort.signal});
        footer.append(cancel, this.saveButton);
        return footer;
    }

    private onInputKeyDown(event: KeyboardEvent): void {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        const value = normalizeTag(this.input.value);
        if (!value) { void this.commit(); return; }
        this.cycleTag(value);
        this.input.value = '';
        this.render();
    }

    /** Cycle: partial -> checked -> unchecked; unchecked -> checked; checked -> unchecked. */
    private cycleTag(raw: string): void {
        const label = normalizeTag(raw);
        if (!label) return;
        const key = label.toLowerCase();
        const entry = this.states.get(key);
        if (!entry) {
            this.states.set(key, {label, state: 'checked'});
            this.initialStates.set(key, 'unchecked');
            return;
        }
        entry.state = entry.state === 'checked' ? 'unchecked' : 'checked';
    }

    private render(): void {
        this.renderSelected();
        this.renderSuggestions();
    }

    private renderSelected(): void {
        this.selectedEl.replaceChildren();
        for (const entry of this.states.values()) {
            if (entry.state === 'unchecked') continue;
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.tagState = entry.state;
            button.className = entry.state === 'partial'
                ? 'workbench-tag-editor__pill workbench-tag-editor__pill--partial'
                : 'workbench-tag-editor__pill';
            button.textContent = entry.state === 'partial' && entry.count && entry.total
                ? `◐ ${entry.label} (${entry.count}/${entry.total})`
                : `${entry.label} ×`;
            button.setAttribute('aria-label', this.options.labels.removeTag(entry.label));
            button.addEventListener('click', () => { this.cycleTag(entry.label); this.render(); });
            this.selectedEl.append(button);
        }
    }

    private renderSuggestions(): void {
        this.suggestionsEl.replaceChildren();
        const query = normalizeTag(this.input.value);
        const lowered = query.toLowerCase();
        const pool = [...this.states.values()].filter(item => !lowered || item.label.toLowerCase().includes(lowered));
        const hasExact = !!query && pool.some(item => item.label.toLowerCase() === lowered);
        if (query && !hasExact) this.suggestionsEl.append(this.createSuggestionButton(query, this.options.labels.createLabel(query), true, 'unchecked'));
        for (const item of pool.slice(0, 18)) {
            const prefix = item.state === 'checked' ? '✓ ' : item.state === 'partial' ? '◐ ' : '';
            const suffix = item.state === 'partial' && item.count && item.total ? ` (${item.count}/${item.total})` : '';
            this.suggestionsEl.append(this.createSuggestionButton(item.label, `${prefix}${item.label}${suffix}`, false, item.state));
        }
        if (!this.suggestionsEl.childElementCount) {
            const empty = document.createElement('span');
            empty.className = 'workbench-tag-editor__empty';
            empty.textContent = this.options.labels.emptySuggestions;
            this.suggestionsEl.append(empty);
        }
    }

    private createSuggestionButton(tag: string, text: string, clearInput: boolean, state: TagSelectionState): HTMLButtonElement {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.tagState = state;
        button.className = 'workbench-tag-editor__suggestion';
        button.classList.toggle('is-active', state === 'checked');
        button.classList.toggle('is-partial', state === 'partial');
        button.setAttribute('aria-pressed', state === 'checked' ? 'true' : state === 'partial' ? 'mixed' : 'false');
        button.textContent = text;
        button.addEventListener('click', () => {
            this.cycleTag(tag);
            if (clearInput) this.input.value = '';
            this.render();
            this.input.focus();
        });
        return button;
    }

    private computeDelta(): TagEditorDelta {
        const selected: string[] = [], add: string[] = [], remove: string[] = [];
        for (const [key, entry] of this.states) {
            const initial = this.initialStates.get(key) ?? 'unchecked';
            if (entry.state === 'checked') {
                selected.push(entry.label);
                if (initial !== 'checked') add.push(entry.label);
            } else if (entry.state === 'unchecked' && initial !== 'unchecked') {
                remove.push(entry.label);
            }
        }
        return {selected, add, remove};
    }

    private async commit(): Promise<void> {
        if (this.saving) return;
        const pending = normalizeTag(this.input.value);
        if (pending) this.cycleTag(pending);
        const delta = this.computeDelta();
        this.saving = true;
        this.saveButton.disabled = true;
        try {
            await this.options.onSave(delta.selected, delta);
            this.close();
        } finally {
            this.saving = false;
            this.saveButton.disabled = false;
        }
    }
}
