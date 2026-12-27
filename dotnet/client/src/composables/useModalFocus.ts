import { nextTick, onBeforeUnmount, onMounted, watch, type Ref } from 'vue';

// Search, help and photos can all open over a record. Only the top layer handles keys
// and returns focus. A lower layer may unmount while navigation is still in progress.
const layers: Ref<HTMLElement | null>[] = [];

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type=hidden])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

// Keeps keyboard focus inside an open overlay and hands it back when the overlay closes.
// aria-modal only tells assistive technology that the rest of the page is inert; without
// this, Tab still walks out into the navigation behind the panel.
export function useModalFocus(container: Ref<HTMLElement | null>, isOpen: () => boolean, dismiss: () => void) {
  let opener: HTMLElement | null = null;
  const onTop = () => layers[layers.length - 1] === container;

  function reachable(): HTMLElement[] {
    const root = container.value;
    if (!root) return [];
    return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || !onTop() || !isOpen() || !container.value) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
      return;
    }
    if (event.key !== 'Tab') return;

    const items = reachable();
    if (items.length === 0) {
      event.preventDefault();
      container.value.focus();
      return;
    }

    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const inside = active ? container.value.contains(active) : false;

    if (!inside) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && (active === first || active === container.value)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // The page scrolls on <html>, not <body>: the overflow-x: clip on <html> keeps <body>'s
  // overflow from reaching the window, so hiding <body>'s overflow left the page scrolling
  // behind the panel.
  function lockScroll() {
    layers.push(container);
    if (layers.length > 1) return;
    const root = document.documentElement;
    const scrollbar = window.innerWidth - root.clientWidth;
    // A reserved scrollbar gutter (app.css) stays when the overflow is hidden, so the page
    // already holds still; otherwise fill the gap the scrollbar leaves.
    const gutterKept = getComputedStyle(root).getPropertyValue('scrollbar-gutter').startsWith('stable');
    root.style.overflow = 'hidden';
    if (scrollbar > 0 && !gutterKept) root.style.paddingRight = `${scrollbar}px`;
  }

  function releaseScroll() {
    const index = layers.indexOf(container);
    if (index < 0) return;
    layers.splice(index, 1);
    if (layers.length) return;
    const root = document.documentElement;
    root.style.overflow = '';
    root.style.paddingRight = '';
  }

  watch(isOpen, async (open) => {
    if (open) {
      opener = document.activeElement as HTMLElement | null;
      lockScroll();
      await nextTick();
      if (onTop()) container.value?.focus();
    } else {
      const restore = onTop();
      releaseScroll();
      const parent = layers[layers.length - 1]?.value;
      if (restore) {
        if (opener?.isConnected && (!parent || parent.contains(opener))) opener.focus();
        else parent?.focus();
      }
      opener = null;
    }
  }, { immediate: true });

  onMounted(() => document.addEventListener('keydown', onKeydown));

  onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKeydown);
    releaseScroll();
  });
}
