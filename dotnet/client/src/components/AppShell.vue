<template>
  <div class="app-shell" :class="{ 'account-open': accountOpen, 'sidebar-collapsed': railMode }" @keydown="onShellKeydown">
    <a class="skip-link" href="#main-content">Skip to content</a>

    <div class="account-scrim" aria-hidden="true" @click="closeAccount"></div>

    <!-- On wide screens this is the navigation sidebar. On narrow screens the navigation moves
         to the tab bar and this element becomes the account sheet opened from the header. -->
    <aside
      id="app-sidebar"
      ref="sidebar"
      class="sidebar"
      :class="{ open: accountOpen }"
      tabindex="-1"
      :role="sheetMode ? 'dialog' : undefined"
      :aria-modal="sheetMode && accountOpen ? 'true' : undefined"
      :aria-labelledby="sheetMode ? 'account-sheet-title' : undefined"
      @pointerover="showTip"
      @pointerout="hideTip"
      @focusin="showTip"
      @focusout="hideTip"
      @click="tip = null"
      @scroll.capture="tip = null"
    >
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" focusable="false">
            <polyline points="3.5 17.5 8 13 11 15 13.5 11.5" stroke="#FFFFFF" stroke-width="2.4" />
            <polyline
              points="13.5 11.5 16.8 8.2 20.5 6"
              stroke="#86D9C5"
              stroke-width="2.4"
              stroke-dasharray="1.4 2.6"
              stroke-dashoffset="0.7"
            />
            <circle cx="13.5" cy="11.5" r="2.28" fill="#FFFFFF" />
          </svg>
        </span>
        <p class="brand-name">ProphetOps</p>
        <p class="brand-subtitle">{{ businessName }}</p>
        <!-- Wide screens only: folds the sidebar to its icons, and remembers the choice. -->
        <button
          type="button"
          class="sidebar-toggle"
          :aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
          :aria-expanded="collapsed ? 'false' : 'true'"
          aria-controls="app-sidebar"
          :data-tip="collapsed ? 'Expand sidebar' : undefined"
          :title="collapsed ? undefined : 'Collapse sidebar'"
          @click="toggleSidebar"
        >
          <UiIcon :name="collapsed ? 'sidebar-expand' : 'sidebar-collapse'" />
        </button>
      </div>

      <button
        type="button"
        class="sidebar-search"
        aria-keyshortcuts="Control+K Meta+K"
        :data-tip="`Search · ${modKey} K`"
        @click="openPalette"
      >
        <UiIcon name="search" class="sidebar-search-icon" />
        <span class="nav-label">Search</span>
        <kbd>{{ modKey }} K</kbd>
      </button>

      <nav class="sidebar-nav" aria-label="Main navigation">
        <RouterLink
          v-for="item in items"
          :key="item.path"
          :to="item.path"
          class="nav-item"
          active-class="active"
          :data-tip="item.label"
        >
          <NavIcon :name="item.icon" class="nav-item-icon" />
          <span class="nav-label">{{ item.label }}</span>
        </RouterLink>
      </nav>

      <!-- Home is the forecast itself; elsewhere the sidebar keeps this month's figure in view. -->
      <ForecastPulse v-if="route.path !== '/home'" />

      <footer class="sidebar-account">
        <div class="sheet-heading">
          <h2 id="account-sheet-title">Account</h2>
          <button class="sheet-close" type="button" @click="closeAccount">Close</button>
        </div>

        <div class="sidebar-account-identity" :data-tip="`${state.user?.name ?? ''} · ${displayRole}`">
          <span class="sidebar-account-avatar" aria-hidden="true">{{ initials }}</span>
          <div class="sidebar-account-details">
            <p class="sidebar-account-name" :title="state.user?.name">{{ state.user?.name }}</p>
            <p class="sidebar-account-role">{{ displayRole }}</p>
          </div>
        </div>

        <RouterLink
          v-for="link in accountLinks"
          :key="link.path"
          :to="link.path"
          class="sidebar-account-link"
          active-class="active"
          :data-tip="link.label"
          @click="closeAccount"
        >
          <NavIcon :name="link.icon" class="nav-item-icon" />
          <span class="nav-label">{{ link.label }}</span>
        </RouterLink>

        <button
          class="sidebar-account-link"
          type="button"
          aria-keyshortcuts="Shift+?"
          data-tip="Help &amp; shortcuts"
          @click="showHelp"
        >
          <UiIcon name="help" class="nav-item-icon" />
          <span class="nav-label">Help &amp; shortcuts</span>
        </button>

        <button v-if="canInstall" class="sidebar-account-link" type="button" data-tip="Install ProphetOps" @click="installApp">
          <UiIcon name="download" class="nav-item-icon" />
          <span class="nav-label">Install ProphetOps</span>
        </button>

        <button
          class="sidebar-logout"
          type="button"
          :disabled="signingOut"
          :data-tip="signingOut ? 'Logging out…' : 'Log out'"
          @click="signOut"
        >
          <UiIcon name="logout" class="nav-item-icon" />
          <span class="nav-label">{{ signingOut ? 'Logging out…' : 'Log out' }}</span>
        </button>
        <p v-if="signOutError" class="sidebar-account-error" role="alert">{{ signOutError }}</p>
      </footer>
    </aside>

    <!-- The label beside an icon of the folded sidebar, on hover or keyboard focus. Screen readers
         already have the name from the item itself. -->
    <div v-if="tip" class="rail-tip" :style="{ top: `${tip.top}px` }" aria-hidden="true">{{ tip.text }}</div>

    <main id="main-content" class="main-panel" tabindex="-1">
      <!-- Wide screens keep the page's name for screen readers only: the sidebar already marks the
           page. Narrower screens, whose sidebar is put away, show it beside search and the account. -->
      <header class="page-header" :class="{ 'has-actions': !!$slots.actions }">
        <h1 class="page-title">{{ title }}</h1>

        <div v-if="$slots.actions" class="page-actions">
          <slot name="actions" />
        </div>

        <button class="header-search" type="button" aria-label="Search" @click="openPalette">
          <UiIcon name="search" />
        </button>

        <button
          class="account-button"
          type="button"
          aria-label="Account"
          aria-haspopup="dialog"
          aria-controls="app-sidebar"
          :aria-expanded="accountOpen ? 'true' : 'false'"
          @click="accountOpen = !accountOpen"
        >
          <span class="account-button-avatar" aria-hidden="true">{{ initials }}</span>
        </button>
      </header>

      <slot />
    </main>

    <nav class="tab-bar" aria-label="Main navigation" :style="{ '--tab-count': items.length }">
      <RouterLink
        v-for="item in items"
        :key="item.path"
        :to="item.path"
        class="tab-bar-item"
        active-class="active"
      >
        <span class="tab-bar-icon">
          <NavIcon :name="item.icon" />
        </span>
        <span class="tab-bar-label">{{ item.label }}</span>
      </RouterLink>
    </nav>

    <ToastHost />
    <CommandPalette />
    <HelpPanel />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from '../stores/auth';
import { accountLinksFor, canAccess, canSeeForecast, navFor } from '../nav';
import { useMediaQuery } from '../composables/useMediaQuery';
import { useModalFocus } from '../composables/useModalFocus';
import { closePalette, openHelp, openPalette, useHelpState } from '../composables/useHelp';
import { useInstall } from '../composables/usePwaInstall';
import { useBusinessDate } from '../composables/useBusinessDate';
import { isTypingTarget, modKey, openOverlays, overlayOpen } from '../keyboard';
import { useRecentsFor } from '../recents';
import CommandPalette from './CommandPalette.vue';
import HelpPanel from './HelpPanel.vue';
import NavIcon from './NavIcon.vue';
import UiIcon from './UiIcon.vue';
import ForecastPulse from './forecast/ForecastPulse.vue';
import ToastHost from './ToastHost.vue';

defineProps<{ title: string }>();

const route = useRoute();
const router = useRouter();
const { state, logout } = useAuth();
const accountOpen = ref(false);
const sidebar = ref<HTMLElement | null>(null);
const signingOut = ref(false);
const signOutError = ref('');

// Matches the stylesheet breakpoint where the sidebar turns into the account sheet.
const sheetMode = useMediaQuery('(max-width: 1024px)');

useModalFocus(sidebar, () => accountOpen.value && sheetMode.value);

watch(sheetMode, (narrow) => {
  if (!narrow) accountOpen.value = false;
});

// ----- Folding the sidebar -----
// On wide screens the sidebar can fold to a rail of icons, which gives the page more room. The
// choice is kept on this device. Narrow screens use the tab bar instead, so the rail never shows.

const SIDEBAR_KEY = 'prophetops.sidebar';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

const collapsed = ref(readCollapsed());
const railMode = computed(() => collapsed.value && !sheetMode.value);

function toggleSidebar() {
  collapsed.value = !collapsed.value;
  tip.value = null;
  try {
    localStorage.setItem(SIDEBAR_KEY, collapsed.value ? 'collapsed' : 'expanded');
  } catch {
    // The choice still holds for this visit.
  }
}

// The rail's labels: one floating label beside whichever icon is pointed at or focused.
const tip = ref<{ text: string; top: number } | null>(null);

function tipTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  const target = node.closest<HTMLElement>('[data-tip]');
  return target && sidebar.value?.contains(target) ? target : null;
}

function showTip(event: Event) {
  if (!railMode.value) return;
  const target = tipTarget(event.target);
  if (!target?.dataset.tip) {
    tip.value = null;
    return;
  }
  const box = target.getBoundingClientRect();
  tip.value = { text: target.dataset.tip, top: Math.round(box.top + box.height / 2) };
}

function hideTip(event: PointerEvent | FocusEvent) {
  // Moving within one item, or straight onto another, keeps a label up: the next one replaces it.
  if (tipTarget(event.relatedTarget)) return;
  tip.value = null;
}

watch(railMode, () => {
  tip.value = null;
});

watch(() => route.fullPath, () => {
  accountOpen.value = false;
});

function closeAccount() {
  accountOpen.value = false;
}

function onShellKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && accountOpen.value) closeAccount();
}

const items = computed(() => navFor(state.user?.role));
const accountLinks = computed(() => accountLinksFor(state.user?.role));

const initials = computed(() =>
  (state.user?.name ?? 'PO')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase());

const displayRole = computed(() =>
  state.user?.role === 'Owner / Management' ? 'Owner' : state.user?.role ?? 'User');

// Recently opened records belong to whoever is signed in.
useRecentsFor(state.user?.email);
watch(() => state.user?.email, (email) => useRecentsFor(email));

function showHelp() {
  accountOpen.value = false;
  openHelp();
}

// Offered only where the browser can install the app; Safari users follow the help topic.
const { canInstall, install } = useInstall();

async function installApp() {
  accountOpen.value = false;
  await install();
}

// ----- Keyboard shortcuts -----
// Ctrl+K (⌘K) searches from anywhere. The rest are single keys, which wait while someone is
// typing in a field or a panel is open: / searches the list, N adds, E edits the open record,
// G then a letter goes to a page, ? opens help.

const helpState = useHelpState();
const goKeys: Record<string, string> = { h: '/home', b: '/bookings', p: '/packages', e: '/expenses', r: '/reports', t: '/team' };
let goPending = false;
let goTimer: ReturnType<typeof setTimeout> | undefined;

function topDialog(): HTMLElement | null {
  const dialogs = openOverlays('[role="dialog"][aria-modal="true"]');
  return dialogs.length ? dialogs[dialogs.length - 1] : null;
}

function onShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return;
  const key = event.key;

  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key.toLowerCase() === 'k') {
    event.preventDefault();
    if (helpState.paletteOpen) closePalette();
    else openPalette();
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;

  if (key === 'e' || key === 'E') {
    const edit = topDialog()?.querySelector<HTMLButtonElement>('[aria-keyshortcuts="E"]:not(:disabled)');
    if (edit) {
      event.preventDefault();
      edit.click();
      return;
    }
  }
  if (overlayOpen()) return;

  if (goPending) {
    goPending = false;
    clearTimeout(goTimer);
    const path = goKeys[key.toLowerCase()];
    if (path && canAccess(state.user?.role, path)) {
      event.preventDefault();
      if (route.path !== path) void router.push(path);
    }
    return;
  }

  switch (key) {
    case '/': {
      // Only the list on this page; Ctrl+K is the search for everything.
      const search = document.querySelector<HTMLInputElement>('.main-panel .search-field input');
      if (search) {
        event.preventDefault();
        search.focus();
      }
      break;
    }
    case '?':
      event.preventDefault();
      openHelp('shortcuts');
      break;
    case 'n':
    case 'N': {
      // The button that adds to the list on show, in the list's tools or, with no list yet, its empty state.
      const add = document.querySelector<HTMLButtonElement>('.main-panel [aria-keyshortcuts="N"]:not(:disabled)');
      if (add) {
        event.preventDefault();
        add.click();
      }
      break;
    }
    case 'g':
    case 'G':
      goPending = true;
      clearTimeout(goTimer);
      goTimer = setTimeout(() => {
        goPending = false;
      }, 1500);
      break;
  }
}

// The agency's name comes from the signed-in settings rather than the app itself.
const { businessName, load: loadBusiness } = useBusinessDate();

onMounted(() => {
  document.addEventListener('keydown', onShortcut);
  void loadBusiness();
});
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onShortcut);
  clearTimeout(goTimer);
});

async function signOut() {
  if (signingOut.value) return;
  signingOut.value = true;
  signOutError.value = '';
  try {
    await logout();
    accountOpen.value = false;
    await router.replace('/login');
  } catch {
    signOutError.value = 'Unable to log out. Please try again.';
  } finally {
    signingOut.value = false;
  }
}
</script>
