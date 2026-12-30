export interface KeyActions {
  selectCard(index: number): void;
  cycleTarget(step: 1 | -1, viaTab?: boolean): boolean;
  confirm(): void;
  cancel(): void;
  endTurn(): void;
}

/**
 * Keyboard play: 1-9 (0 = tenth) select a card, arrows / Tab move the target cursor,
 * Enter plays, Escape cancels, E ends the turn. Returns an unbind function.
 */
export function bindKeys(actions: KeyActions): () => void {
  const onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      actions.selectCard(e.key === '0' ? 9 : Number(e.key) - 1);
      return;
    }
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        if (actions.cycleTarget(1)) e.preventDefault();
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        if (actions.cycleTarget(-1)) e.preventDefault();
        break;
      case 'Tab':
        if (actions.cycleTarget(e.shiftKey ? -1 : 1, true)) e.preventDefault();
        break;
      case 'Enter':
        // Handled here so a focused button does not also fire its click.
        e.preventDefault();
        // Holding Enter after closing details must not also play the pending card.
        if (!e.repeat) actions.confirm();
        break;
      case 'Escape':
        actions.cancel();
        break;
      case 'e':
      case 'E':
        e.preventDefault();
        actions.endTurn();
        break;
      default:
        break;
    }
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}
