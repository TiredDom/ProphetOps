<template>
  <AppShell title="Packages">
    <section class="dss-page">
      <PackageDetail
        :open="detailOpen"
        :pkg="detailPackage"
        :can-see-history="canSeeHistory"
        :can-book="canBook"
        :can-edit="canManagePackages"
        :history-version="historyVersion"
        :demand="detailPackage ? demandOf(detailPackage) : null"
        :demand-months="outlook?.months ?? []"
        :basis="outlook?.basisPeriod ?? null"
        :bookings="detailBookings"
        :bookings-state="bookingsState"
        @retry-bookings="loadBookings"
        @close="detailOpen = false"
        @edit="editFromDetail"
        @view-photo="detailPackage && openLightbox(detailPackage)"
        @use-price="usePrice"
      />

      <Drawer :open="showForm" :title="editingCode ? 'Edit package' : 'New package'" :dirty="formDirty" @close="closeForm">
        <p v-if="formError" class="drawer-form-error" role="alert">{{ formError }}</p>
        <p v-if="mergeNotice" class="drawer-form-merge" role="status">{{ mergeNotice }}</p>
        <p v-if="prefillNotice" class="drawer-form-merge" role="status">{{ prefillNotice }}</p>
        <p v-if="!editingCode && draftRestoredAt" class="drawer-form-merge" role="status">
          Restored the package you started {{ draftStartedLabel() }}; nothing was lost.
          <button type="button" class="field-note-action" @click="startOver">Start over</button>
        </p>
        <FormProblems :problems="attempted ? problems : []" @focus="focusField" />

        <div class="form-grid">
          <FormField
            :id="fieldId('packageName')"
            label="Package name"
            wide
            :error="errors.packageName"
            :note="theirNote('packageName') || sameNameNote"
            :note-action="theirNote('packageName') ? 'Use saved value' : undefined"
            @note-action="useTheirs('packageName')"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model.trim="form.packageName"
              maxlength="120"
              required
              :aria-invalid="f.invalid ? 'true' : undefined"
              :aria-describedby="f.describedBy"
              @blur="touch('packageName')"
            />
          </FormField>

          <FormField
            :id="fieldId('id')"
            label="Package ID"
            :error="errors.id"
            :hint="editingCode ? 'Fixed once saved' : 'Shown on bookings and exports'"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model.trim="form.id"
              maxlength="40"
              :readonly="!!editingCode"
              required
              :aria-invalid="f.invalid ? 'true' : undefined"
              :aria-describedby="f.describedBy"
              @blur="touch('id')"
            />
          </FormField>

          <FormField
            :id="fieldId('duration')"
            label="Duration"
            optional
            :note="theirNote('duration')"
            :note-action="theirNote('duration') ? 'Use saved value' : undefined"
            @note-action="useTheirs('duration')"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model.trim="form.duration"
              maxlength="80"
              placeholder="e.g. 3 days, 2 nights"
              :aria-describedby="f.describedBy"
            />
          </FormField>

          <FormField
            :id="fieldId('destination')"
            label="Destination"
            wide
            :error="errors.destination"
            :note="theirNote('destination')"
            :note-action="theirNote('destination') ? 'Use saved value' : undefined"
            @note-action="useTheirs('destination')"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model.trim="form.destination"
              maxlength="120"
              list="package-destinations"
              autocomplete="off"
              required
              :aria-invalid="f.invalid ? 'true' : undefined"
              :aria-describedby="f.describedBy"
              @blur="touch('destination')"
            />
            <datalist id="package-destinations">
              <option v-for="place in destinationNames" :key="place" :value="place"></option>
            </datalist>
          </FormField>

          <FormField
            :id="fieldId('basePrice')"
            label="Price per passenger"
            wide
            :error="errors.basePrice"
            hint="New bookings on this package start from this price"
            :note="theirNote('basePrice')"
            :note-action="theirNote('basePrice') ? 'Use saved value' : undefined"
            @note-action="useTheirs('basePrice')"
            v-slot="f"
          >
            <MoneyField
              :id="f.id"
              v-model="form.basePrice"
              :invalid="f.invalid"
              :described-by="f.describedBy"
              @blur="touch('basePrice')"
            />
          </FormField>

          <FormField
            :id="fieldId('availableSlots')"
            label="Open slots"
            :error="errors.availableSlots"
            hint="Still for sale. A booking takes its passengers from here."
            :note="theirNote('availableSlots')"
            :note-action="theirNote('availableSlots') ? 'Use saved value' : undefined"
            @note-action="useTheirs('availableSlots')"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model.number="form.availableSlots"
              type="number"
              min="0"
              step="1"
              inputmode="numeric"
              :aria-invalid="f.invalid ? 'true' : undefined"
              :aria-describedby="f.describedBy"
              @blur="touch('availableSlots')"
            />
          </FormField>

          <FormField
            :id="fieldId('soldCount')"
            label="Sold slots"
            :error="errors.soldCount"
            hint="Kept up to date by bookings. Change it only to correct a mistake."
            :note="theirNote('soldCount')"
            :note-action="theirNote('soldCount') ? 'Use saved value' : undefined"
            @note-action="useTheirs('soldCount')"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model.number="form.soldCount"
              type="number"
              min="0"
              step="1"
              inputmode="numeric"
              :aria-invalid="f.invalid ? 'true' : undefined"
              :aria-describedby="f.describedBy"
              @blur="touch('soldCount')"
            />
          </FormField>

          <p class="slot-total field-wide" aria-live="polite">{{ slotTotalText }}</p>

          <FormField
            :id="fieldId('inclusions')"
            label="Inclusions"
            optional
            wide
            :note="theirNote('inclusions')"
            :note-action="theirNote('inclusions') ? 'Use saved value' : undefined"
            @note-action="useTheirs('inclusions')"
            v-slot="f"
          >
            <textarea
              :id="f.id"
              v-model.trim="form.inclusions"
              maxlength="420"
              rows="3"
              placeholder="Hotel, transfers, tours, meals"
              :aria-describedby="f.describedBy"
            ></textarea>
          </FormField>

          <div class="form-field field-wide">
            <span class="form-field-label">Package photo</span>

            <p v-if="!editingCode" class="image-hint">
              Save the package first, then reopen it to add a photo.
            </p>

            <template v-else>
              <div class="image-row">
                <button
                  v-if="editingImage"
                  type="button"
                  class="image-preview image-preview-zoom"
                  :aria-label="'View photo of ' + form.packageName"
                  @click="openPreviewLightbox"
                >
                  <img :src="editingImage" alt="" />
                </button>

                <div class="image-actions">
                  <input
                    ref="fileInput"
                    class="visually-hidden"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    @change="pickImage"
                  />
                  <button
                    class="secondary-button"
                    type="button"
                    :disabled="imageBusy"
                    @click="fileInput?.click()"
                  >
                    <UiIcon name="image" />
                    {{ imageBusy ? 'Uploading…' : editingImage ? 'Replace photo' : 'Add a photo' }}
                  </button>
                  <button
                    v-if="editingImage"
                    class="table-link"
                    type="button"
                    :disabled="imageBusy"
                    @click="dropImage"
                  >
                    Remove
                  </button>
                </div>
              </div>

              <p v-if="imageError" class="image-error" role="alert">{{ imageError }}</p>
              <p v-else class="image-hint">JPEG, PNG, or WebP. Up to 4 MB.</p>
            </template>
          </div>
        </div>

        <template #footer="{ requestClose }">
          <button class="secondary-button" type="button" :disabled="saving" @click="requestClose">Cancel</button>
          <button class="primary-button" type="button" :disabled="saving" @click="save">
            {{ saving ? 'Saving…' : editingCode ? 'Save changes' : 'Save package' }}
          </button>
        </template>
      </Drawer>

      <Drawer :open="showImport" title="Import packages from a file" @close="showImport = false">
        <p class="import-hint">
          Export the sheet as a CSV file with the columns package, destination, and price.
          The columns code (the package ID), duration, inclusions, and slots are optional,
          and extra columns are ignored.
        </p>

        <p v-if="importError" class="drawer-form-error" role="alert">{{ importError }}</p>

        <div class="import-pick">
          <input
            ref="importFileInput"
            class="visually-hidden"
            type="file"
            accept=".csv,text/csv"
            @change="pickImportFile"
          />
          <button class="secondary-button" type="button" :disabled="importBusy" @click="importFileInput?.click()">
            {{ importFile ? 'Choose a different file' : 'Choose CSV file' }}
          </button>
          <span v-if="importFile" class="import-filename">{{ importFile.name }}</span>
        </div>

        <template v-if="importPreviewData">
          <dl class="import-summary">
            <div>
              <dt>Will be imported</dt>
              <dd>{{ count(importable) }}</dd>
            </div>
            <div v-if="importPreviewData.duplicates">
              <dt>Already in the catalog</dt>
              <dd>{{ count(importPreviewData.duplicates) }}</dd>
            </div>
            <div v-if="importPreviewData.skipped">
              <dt>Rows that could not be read</dt>
              <dd>{{ count(importPreviewData.skipped) }}</dd>
            </div>
            <div>
              <dt>Destinations</dt>
              <dd>{{ count(importPreviewData.destinations) }}</dd>
            </div>
            <div>
              <dt>Total open slots</dt>
              <dd>{{ count(importPreviewData.totalSlots) }}</dd>
            </div>
          </dl>

          <p v-if="importPreviewData.duplicateNames.length" class="import-hint">
            Already in the catalog: {{ importPreviewData.duplicateNames.slice(0, 5).join(', ') }}<template v-if="importPreviewData.duplicateNames.length > 5"> and {{ importPreviewData.duplicateNames.length - 5 }} more</template>.
          </p>

          <div v-if="importPreviewData.warnings.length" class="import-notes import-warnings">
            <p class="import-notes-title">Read with a caution</p>
            <p v-for="w in importPreviewData.warnings.slice(0, 8)" :key="'w' + w.line">
              Line {{ w.line }}: {{ w.reason }}
            </p>
            <p v-if="importPreviewData.warnings.length > 8">
              and {{ importPreviewData.warnings.length - 8 }} more.
            </p>
          </div>

          <div v-if="importPreviewData.problems.length" class="import-notes import-problems">
            <p class="import-notes-title">Rows that will be skipped</p>
            <p v-for="p in importPreviewData.problems.slice(0, 8)" :key="'p' + p.line">
              Line {{ p.line }}: {{ p.reason }}
            </p>
            <p v-if="importPreviewData.problems.length > 8">
              and {{ importPreviewData.problems.length - 8 }} more.
            </p>
          </div>

          <p class="import-hint">
            Nothing is saved until you press import. Imported packages start with the slots
            the file gives them and can be edited afterwards like any other package.
          </p>
        </template>

        <template #footer>
          <button class="secondary-button" type="button" :disabled="importBusy" @click="showImport = false">Cancel</button>
          <button
            class="primary-button"
            type="button"
            :disabled="importBusy || importable === 0"
            @click="commitImport"
          >
            {{ importBusy ? 'Working…' : importable > 0
              ? 'Import ' + count(importable) + ' package' + (importable === 1 ? '' : 's')
              : 'Nothing to import' }}
          </button>
        </template>
      </Drawer>

      <OutlookStrip
        v-if="!loading && packages.length"
        :months="outlook?.months ?? []"
        :pending-outlook="!outlookSettled"
      />

      <div v-if="loading" class="content-panel">
        <Skeleton :rows="8" />
      </div>

      <div v-else-if="loadError" class="content-panel load-error" role="alert">
        <p class="load-error-title">The packages could not be loaded</p>
        <p class="load-error-text">Check the connection, then try again. Nothing has been changed.</p>
        <button class="secondary-button" type="button" @click="retryLoad">Try again</button>
      </div>
      <EmptyState
        v-else-if="packages.length === 0"
        title="No packages yet"
        message="Add your first travel package to start tracking available slots and sales."
      >
        <template v-if="canManagePackages" #action>
          <button class="primary-button" type="button" aria-keyshortcuts="N" @click="openForm">Add package</button>
          <button class="secondary-button" type="button" @click="openImport">
            <UiIcon name="upload" />
            Import from a file
          </button>
        </template>
      </EmptyState>

      <section v-else class="content-panel ledger" aria-label="Packages">
        <!-- 1. Find: the search, with the order beside it on phones -->
        <LedgerTools :stacked="stacked" class="is-search-only">
          <template #search>
            <SearchField v-model="filters.q" placeholder="Search name, destination or ID" />
            <!-- Phones have no column headings to sort by, so the order is a small picker beside the search. -->
            <span v-if="stacked" class="ledger-tools-end">
              <label class="records-sort ledger-sort" :title="`Order: ${sortLabel}`">
                <span class="visually-hidden">Sort packages</span>
                <UiIcon name="sort" />
                <select v-model="filters.sort">
                  <option v-for="option in sortOptions" :key="option.key" :value="option.key">{{ option.label }}</option>
                </select>
              </label>
            </span>
          </template>
          <template #actions>
            <ListActions :items="menuItems" :add-label="canManagePackages ? 'Add package' : ''" @add="openForm" />
          </template>
        </LedgerTools>

        <!-- 2. What the packages on show still have to sell and, for those who see the forecast, how many
             may run short. Each figure follows the search and the other's filter; the level cards are the
             slots filter. In each tile the action comes last, so a screen reader says the figure first. -->
        <div class="ledger-summary">
          <div class="ledger-stats is-thirds" aria-live="polite">
            <div class="ledger-stat" :class="showDemandTile ? 'is-wide' : 'is-full'">
              <span class="ledger-stat-label">Open slots today</span>
              <strong class="ledger-stat-figure">{{ count(openSlots) }}</strong>
              <span class="ledger-stat-note ledger-stat-parts">
                <span>{{ countLabel(filtered.length) }}</span><span class="ledger-stat-sep">·</span><span>{{ count(soldSlots) }} sold</span>
              </span>
              <span class="ledger-stat-action">
                <button v-if="isFiltered" class="ledger-chip" type="button" @click="clearFilters">
                  <UiIcon name="close" />Clear filters
                </button>
              </span>
            </div>
            <div v-if="showDemandTile" class="ledger-stat" :class="{ 'is-active': shortOnly }">
              <span class="ledger-stat-label">May run short</span>
              <strong v-if="demandReady" class="ledger-stat-figure">
                {{ count(shortInView.length) }} <span class="ledger-stat-unit">{{ shortInView.length === 1 ? 'package' : 'packages' }}</span>
              </strong>
              <strong v-else class="ledger-stat-figure is-waiting" aria-hidden="true">–</strong>
              <span v-if="demandReady" class="ledger-stat-note ledger-stat-parts">
                <template v-if="likelyInView.length">
                  <span class="record-badge status-risk">{{ count(likelyInView.length) }} likely</span><span class="ledger-stat-sep">·</span><span>by {{ shortBy }}</span>
                </template>
                <span v-else>By {{ shortBy }}</span>
              </span>
              <span v-else class="ledger-stat-note">Checking the forecast…</span>
              <span class="ledger-stat-action">
                <button v-if="shortOnly" class="ledger-chip" type="button" @click="filters.demand = ''">
                  <UiIcon name="close" />Show all
                </button>
                <button
                  v-else-if="demandReady && shortInView.length"
                  class="ledger-chip is-accent"
                  type="button"
                  :aria-label="`Show ${shortInView.length === 1 ? 'it' : 'them'} · ${countLabel(shortInView.length)} that may run short by ${shortBy}`"
                  @click="filters.demand = 'short'"
                >
                  <UiIcon name="forecast" />Show {{ shortInView.length === 1 ? 'it' : 'them' }}
                </button>
              </span>
            </div>
          </div>

          <SlotLevelBar
            :packages="levelPool"
            :alerts="alerts"
            :active="shownStatuses"
            @pick="pickStatus"
          />
        </div>

        <!-- 3. The packages: one line each on phones, the table on wider screens. -->
        <template v-if="filtered.length > 0">
          <div v-if="stacked" class="ledger-list">
            <ul class="record-list">
              <li v-for="p in visiblePackages" :key="p.id">
                <button class="record-item" type="button" @click="openDetail(p)">
                  <span class="record-item-top">
                    <span class="record-item-title">{{ p.packageName }}</span>
                    <span class="record-item-figure">{{ peso(p.basePrice) }}</span>
                  </span>
                  <span class="record-item-sub">{{ placeLabel(p) }} · {{ p.id }}</span>
                  <span class="slot-line">
                    <span class="slot-meter" aria-hidden="true">
                      <span class="slot-sold" :style="{ width: share(p, p.soldCount) }"></span>
                      <span class="slot-reserved" :style="{ width: share(p, p.reservedCount) }"></span>
                    </span>
                  </span>
                  <span class="record-item-meta">
                    <span>
                      <span class="slots-left" :class="tone(p)">{{ slotsLeft(p) }}</span>
                      today · {{ count(p.soldCount) }} sold<template v-if="p.reservedCount"> · {{ count(p.reservedCount) }} on hold</template>
                    </span>
                    <span class="record-badge" :class="badge(p.status)">{{ stateLabel(p.status) }}</span>
                  </span>
                  <span v-if="shortFlag(p)" class="demand-flag">
                    <UiIcon name="forecast" />{{ shortFlag(p) }}
                  </span>
                </button>
              </li>
            </ul>
          </div>

          <div v-else class="dss-table-frame">
            <table class="dss-table records-table packages-table">
              <thead>
                <tr>
                  <SortHeader label="Package" field="name" :sort="filters.sort" @sort="sortBy" />
                  <th scope="col">Destination</th>
                  <SortHeader label="Price" field="price" align="right" :sort="filters.sort" @sort="sortBy" />
                  <SortHeader label="Slots" field="slots" :sort="filters.sort" @sort="sortBy" />
                  <th scope="col">Stock today</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in visiblePackages" :key="p.id" class="record-row" @click="openDetail(p)">
                  <td>
                    <span class="package-cell">
                      <button
                        v-if="p.imageUrl"
                        type="button"
                        class="package-thumb"
                        :aria-label="'View photo of ' + p.packageName"
                        @click.stop="openLightbox(p)"
                      >
                        <img :src="p.imageUrl" alt="" loading="lazy" decoding="async" />
                      </button>
                      <span v-else-if="anyPhotos" class="package-thumb-space" aria-hidden="true"></span>
                      <span class="package-names">
                        <button class="row-open" type="button" @click.stop="openDetail(p)">{{ p.packageName }}</button>
                        <span class="row-subtext">{{ p.id }}</span>
                      </span>
                    </span>
                  </td>
                  <td>
                    <span class="place-name">{{ p.destination }}</span>
                    <span v-if="p.duration" class="row-subtext">{{ p.duration }}</span>
                  </td>
                  <td class="num"><strong>{{ peso(p.basePrice) }}</strong></td>
                  <td class="slots-cell">
                    <span class="slot-meter" aria-hidden="true">
                      <span class="slot-sold" :style="{ width: share(p, p.soldCount) }"></span>
                      <span class="slot-reserved" :style="{ width: share(p, p.reservedCount) }"></span>
                    </span>
                    <span class="slot-text">
                      <span class="slots-left" :class="tone(p)">{{ slotsLeft(p) }}</span>
                      <span class="slot-detail">{{ slotDetail(p) }}</span>
                    </span>
                  </td>
                  <td>
                    <span class="record-badge" :class="badge(p.status)">{{ stateLabel(p.status) }}</span>
                    <span v-if="shortFlag(p)" class="demand-flag">
                      <UiIcon name="forecast" />{{ shortFlag(p) }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <ListFooter
            :shown="shown"
            :total="total"
            :page-size="PAGE"
            noun="packages"
            @more="loadMore"
            @all="showAll"
          />
        </template>

        <div v-else class="records-empty">
          <strong>No packages match</strong>
          <span>{{ emptyMessage }}</span>
          <span class="records-empty-actions">
            <button class="ledger-chip" type="button" @click="clearFilters"><UiIcon name="close" />Clear filters</button>
          </span>
        </div>
      </section>

      <SlotAlertsDrawer
        v-if="alerts"
        :open="showAlerts"
        :alerts="alerts"
        :packages="packages"
        @close="showAlerts = false"
        @saved="onAlertsSaved"
      />

      <Lightbox :url="lightboxUrl" :caption="lightboxName" @close="lightboxUrl = null" />
    </section>
  </AppShell>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppShell from '../components/AppShell.vue';
import type { ActionMenuItem } from '../components/ActionMenu.vue';
import LedgerTools from '../components/LedgerTools.vue';
import ListActions from '../components/ListActions.vue';
import Drawer from '../components/Drawer.vue';
import Skeleton from '../components/Skeleton.vue';
import EmptyState from '../components/EmptyState.vue';
import SearchField from '../components/SearchField.vue';
import ListFooter from '../components/ListFooter.vue';
import Lightbox from '../components/Lightbox.vue';
import PackageDetail from '../components/PackageDetail.vue';
import SlotAlertsDrawer from '../components/SlotAlertsDrawer.vue';
import SlotLevelBar from '../components/SlotLevelBar.vue';
import SortHeader from '../components/SortHeader.vue';
import UiIcon from '../components/UiIcon.vue';
import MoneyField from '../components/MoneyField.vue';
import FormField from '../components/FormField.vue';
import FormProblems from '../components/FormProblems.vue';
import OutlookStrip from '../components/forecast/OutlookStrip.vue';
import { usePaged } from '../composables/usePaged';
import { undoAction, useToast } from '../composables/useToast';
import { useMediaQuery } from '../composables/useMediaQuery';
import { useQueryState } from '../composables/useQueryState';
import { useFieldErrors } from '../composables/useFieldErrors';
import { useFormDraft } from '../composables/useDraft';
import { useAuth } from '../stores/auth';
import { canAccess, canManage, canSeeForecast } from '../nav';
import {
  api,
  ApiError,
  type Booking,
  type PackageDemand,
  type PackageImportPreview,
  type PackageOutlook,
  type PackageRow,
  type PackageInput,
  type SlotAlerts,
} from '../api';
import { count, peso, stateLabel } from '../format';
import { compareText, nextSort, sortParts, type SortDirection } from '../listing';
import { listNames, mergeDraft, nextCode, suggestions } from '../records';
import { rememberRecent } from '../recents';

type PackageRecovery = { kind: 'create'; payload: PackageInput } | { kind: 'stale-edit' };

const PAGE = 50;

const toast = useToast();
const route = useRoute();
const router = useRouter();
const { state: auth } = useAuth();

const packages = ref<PackageRow[]>([]);
const loading = ref(true);
const showForm = ref(false);
const saving = ref(false);
const formError = ref('');
const editingCode = ref<string | null>(null);
const pendingRecovery = ref<PackageRecovery | null>(null);
const createRecoveryError = 'Could not confirm whether this package was saved. Check your connection, then try again before changing this form.';
const staleRecoveryError = 'Could not reload the latest package after a conflict. Check your connection, then try again before saving.';
const historyVersion = ref(0);
// The change history comes from the activity log, which Owner and Admin can read.
const canSeeHistory = computed(() => canAccess(auth.user?.role, '/reports'));
const canBook = computed(() => canAccess(auth.user?.role, '/bookings'));
const canManagePackages = computed(() => canManage(auth.user?.role));

const form = reactive<PackageInput>(blank());

const lightboxUrl = ref<string | null>(null);
const lightboxName = ref('');

const showImport = ref(false);
const importFileInput = ref<HTMLInputElement | null>(null);
const importFile = ref<File | null>(null);
const importPreviewData = ref<PackageImportPreview | null>(null);
const importBusy = ref(false);
const importError = ref('');

const importable = computed(() => {
  const p = importPreviewData.value;
  return p ? Math.max(0, p.valid - p.duplicates) : 0;
});

const menuItems = computed<ActionMenuItem[]>(() => [
  ...(canManagePackages.value && alerts.value
    ? [{
        label: 'Set slot levels',
        hint: `Now Critical at ${count(alerts.value.critical)}, Low at ${count(alerts.value.low)}`,
        icon: 'sliders' as const,
        run: () => { showAlerts.value = true; },
      }]
    : []),
  { label: 'Export packages', hint: 'The whole catalog as a CSV file', icon: 'download', href: '/api/export/packages.csv' },
  ...(canManagePackages.value
    ? [{ label: 'Import from a file', hint: 'Add packages from a CSV sheet', icon: 'upload' as const, run: openImport }]
    : []),
]);

// ----- Filters, kept in the address -----

const sortOptions = [
  { key: 'name-asc', label: 'Name A to Z' },
  { key: 'name-desc', label: 'Name Z to A' },
  { key: 'slots-asc', label: 'Fewest slots left' },
  { key: 'slots-desc', label: 'Most slots left' },
  { key: 'price-desc', label: 'Highest price' },
  { key: 'price-asc', label: 'Lowest price' },
];

const firstDirection: Record<string, SortDirection> = { name: 'asc', price: 'desc', slots: 'asc' };

// What each value of the slots filter shows. Links from Home and search use `low`, which is both.
const STOCK: Record<string, { label: string; statuses: string[] }> = {
  low: { label: 'Low on slots', statuses: ['Critical', 'Low'] },
  critical: { label: 'Critical', statuses: ['Critical'] },
  'low-only': { label: 'Low', statuses: ['Low'] },
  normal: { label: 'Normal', statuses: ['Normal'] },
};

const filters = useQueryState(
  { q: '', stock: '', demand: '', sort: 'name-asc' },
  {
    stock: (value) => value in STOCK,
    demand: (value) => value === 'short',
    sort: (value) => sortOptions.some((option) => option.key === value),
  },
);

const stockLabel = computed(() => STOCK[filters.stock]?.label ?? '');
const shownStatuses = computed(() => STOCK[filters.stock]?.statuses ?? []);

function pickStatus(status: string) {
  const only = Object.keys(STOCK).find((key) => STOCK[key].statuses.join() === status) ?? '';
  filters.stock = filters.stock === only ? '' : only;
}

const stacked = useMediaQuery('(max-width: 860px)');

const alerts = ref<SlotAlerts | null>(null);
const showAlerts = ref(false);

async function loadAlerts() {
  try {
    alerts.value = await api.slotAlerts();
  } catch {
    // The statuses still show; only the line explaining them is left out.
  }
}

async function onAlertsSaved(saved: SlotAlerts) {
  const before = alerts.value;
  alerts.value = saved;
  showAlerts.value = false;
  await load();
  toast.success('Slot levels saved', before ? { action: undoAction(() => undoAlerts(before)) } : undefined);
}

async function undoAlerts(before: SlotAlerts) {
  try {
    alerts.value = await api.saveSlotAlerts(before);
    await load();
    toast.success('The earlier slot levels are back');
  } catch {
    toast.error('Could not put the earlier levels back. Check the connection, then set them again.');
  }
}

// ----- Expected demand, for Owner and Admin -----

// Each package's share of the passenger forecast against its open slots. It is read again whenever
// the packages are, since a save or a booking changes the slots it is compared with.
const outlook = ref<PackageOutlook | null>(null);
let outlookRequest = 0;

const demandReady = computed(() => !!outlook.value?.ok && !!outlook.value.months?.length);
const demandByCode = computed(() => new Map((outlook.value?.packages ?? []).map((d) => [d.code, d])));
const shortBy = computed(() => {
  const months = outlook.value?.months ?? [];
  return months.length > 0 ? months[months.length - 1] : '';
});

function demandOf(p: PackageRow): PackageDemand | null {
  return demandReady.value ? demandByCode.value.get(p.id) ?? null : null;
}

function mayRunShort(p: PackageRow): boolean {
  const status = demandOf(p)?.status;
  return status === 'likely-short' || status === 'could-short';
}

// The list flags only what is likely. The weaker "could", which a wide forecast range puts on many
// packages, shows once someone asks for the packages that may run short.
function shortFlag(p: PackageRow): string {
  const status = demandOf(p)?.status;
  if (status === 'likely-short') return `Likely to run short by ${shortBy.value}`;
  if (status === 'could-short' && shortOnly.value) return `Could run short by ${shortBy.value}`;
  return '';
}

const shortOnly = computed(() => filters.demand === 'short' && demandReady.value);

// The forecast tile holds its place while the first answer is on its way, so the figures do not
// move when it comes. It leaves only if there is no forecast to show.
const outlookSettled = ref(false);
const showDemandTile = computed(() => canSeeForecast(auth.user?.role) && (!outlookSettled.value || demandReady.value));

async function loadOutlook() {
  if (!canSeeForecast(auth.user?.role)) return;
  const request = ++outlookRequest;
  try {
    const answer = await api.packageOutlook(3);
    if (request === outlookRequest) outlook.value = answer;
  } catch {
    // The demand view is extra: the packages work without it.
    if (request === outlookRequest) outlook.value = null;
  } finally {
    if (request === outlookRequest) outlookSettled.value = true;
  }
}

/** The search alone: every figure and card starts from it. */
const searched = computed(() => {
  const q = filters.q.trim().toLowerCase();
  if (!q) return packages.value;
  return packages.value.filter((p) =>
    p.packageName.toLowerCase().includes(q) ||
    p.id.toLowerCase().includes(q) ||
    (p.destination ?? '').toLowerCase().includes(q)
  );
});

function inLevel(p: PackageRow): boolean {
  return !stockLabel.value || shownStatuses.value.includes(p.status);
}

// Each count leaves out its own filter: the level cards count what the search and the forecast filter
// leave, so every card keeps its number while one is picked, and the forecast tile counts what the
// search and the level leave.
const levelPool = computed(() => (shortOnly.value ? searched.value.filter(mayRunShort) : searched.value));
const shortInView = computed(() => searched.value.filter((p) => inLevel(p) && mayRunShort(p)));
const likelyInView = computed(() => shortInView.value.filter((p) => demandOf(p)?.status === 'likely-short'));

const filtered = computed(() => levelPool.value.filter(inLevel));

const sorted = computed(() => {
  const { field, direction } = sortParts(filters.sort);
  const sign = direction === 'asc' ? 1 : -1;
  return [...filtered.value].sort((a, b) => {
    let order = 0;
    if (field === 'price') order = a.basePrice - b.basePrice;
    else if (field === 'slots') order = a.availableSlots - b.availableSlots;
    if (order === 0) order = compareText(a.packageName, b.packageName);
    return order * sign;
  });
});

const { visible: visiblePackages, total, shown, loadMore, showAll } = usePaged(sorted, PAGE);

const openSlots = computed(() => filtered.value.reduce((sum, p) => sum + p.availableSlots, 0));
const soldSlots = computed(() => filtered.value.reduce((sum, p) => sum + p.soldCount, 0));
const anyPhotos = computed(() => visiblePackages.value.some((p) => p.imageUrl));

const isFiltered = computed(() => filters.q.trim() !== '' || stockLabel.value !== '' || shortOnly.value);

function countLabel(n: number): string {
  return `${count(n)} ${n === 1 ? 'package' : 'packages'}`;
}

const sortLabel = computed(() => sortOptions.find((option) => option.key === filters.sort)?.label ?? 'Name A to Z');

const emptyMessage = computed(() => {
  const q = filters.q.trim();
  if (shortOnly.value) {
    if (q) return `No package that may run short matches “${q}”.`;
    if (stockLabel.value) return `No package is both ${stockLabel.value.toLowerCase()} and expected to run short.`;
    return `No package is expected to run short of slots by ${shortBy.value}.`;
  }
  if (q && stockLabel.value) return `No package that is ${stockLabel.value.toLowerCase()} matches “${q}”.`;
  if (q) return `Nothing matches “${q}”. Try a different name, ID or destination.`;
  return filters.stock === 'low' ? 'Every package has slots available.' : `No package is ${stockLabel.value.toLowerCase()} right now.`;
});

function sortBy(field: string) {
  filters.sort = nextSort(filters.sort, field, firstDirection[field] ?? 'asc');
}

function clearFilters() {
  filters.q = '';
  filters.stock = '';
  filters.demand = '';
}

function capacity(p: PackageRow): number {
  return p.availableSlots + p.soldCount + p.reservedCount;
}

function share(p: PackageRow, part: number): string {
  const whole = capacity(p);
  return whole > 0 ? `${Math.min(100, (part / whole) * 100)}%` : '0%';
}

function slotsLeft(p: PackageRow): string {
  if (p.availableSlots === 0) return 'Full';
  return `${count(p.availableSlots)} left`;
}

function slotDetail(p: PackageRow): string {
  const parts = [`of ${count(capacity(p))}`];
  if (p.reservedCount > 0) parts.push(`${count(p.reservedCount)} on hold`);
  return parts.join(' · ');
}

function tone(p: PackageRow): string {
  if (p.status === 'Critical' || p.availableSlots === 0) return 'tone-danger';
  if (p.status === 'Low') return 'tone-warning';
  return '';
}

function placeLabel(p: PackageRow): string {
  return p.duration ? `${p.destination} · ${p.duration}` : p.destination;
}

function badge(value: string): string {
  return 'status-' + value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

// ----- The package panel -----

const detailOpen = ref(false);

// Who booked: every booking is loaded once, the first time a package panel opens, then shared by each
// package opened after. A booking-related change on another page means a fresh load of this page anyway.
const allBookings = ref<Booking[]>([]);
const bookingsState = ref<'loading' | 'ready' | 'error'>('loading');
let bookingsStarted = false;
const detailBookings = computed(() => allBookings.value.filter((b) => b.packageId === detailCode.value));

async function loadBookings() {
  bookingsState.value = 'loading';
  try {
    allBookings.value = (await api.bookings()).bookings;
    bookingsState.value = 'ready';
  } catch {
    bookingsState.value = 'error';
  }
}

watch(detailOpen, (isOpen) => {
  if (isOpen && !bookingsStarted) {
    bookingsStarted = true;
    void loadBookings();
  }
  // The open panel keeps its own address, so Back from a booking or client link returns to it.
  const wanted = isOpen ? detailCode.value ?? undefined : undefined;
  const current = typeof route.query.open === 'string' ? route.query.open : undefined;
  if (wanted !== current && (isOpen || current !== undefined)) {
    void router.replace({ query: { ...route.query, open: wanted } });
  }
});
const detailCode = ref<string | null>(null);
const detailPackage = computed(() => packages.value.find((p) => p.id === detailCode.value) ?? null);
// Set when the form was opened from a package's panel, so closing the form goes back to it.
const returnToDetail = ref(false);

function openDetail(p: PackageRow) {
  detailCode.value = p.id;
  detailOpen.value = true;
  rememberRecent({ kind: 'package', code: p.id, label: p.packageName, detail: `${p.id} · ${p.destination}` });
}

function editFromDetail() {
  const p = detailPackage.value;
  if (!p) return;
  detailOpen.value = false;
  openEdit(p);
  returnToDetail.value = true;
}

const prefillNotice = ref('');

/** A suggested price only fills in the form; a person reviews it and saves, or closes without saving. */
function usePrice(price: number) {
  editFromDetail();
  if (!showForm.value) return;
  form.basePrice = price;
  prefillNotice.value = 'The suggested price is filled in. Review it, then save; bookings already made keep their prices.';
}

// ----- The package form -----

const FIELD_LABELS = {
  packageName: 'Package name',
  id: 'Package ID',
  destination: 'Destination',
  duration: 'Duration',
  basePrice: 'Price per passenger',
  availableSlots: 'Open slots',
  soldCount: 'Sold slots',
  inclusions: 'Inclusions',
} as const;
type PackageField = keyof typeof FIELD_LABELS;

const MERGE_KEYS = [
  'packageName', 'destination', 'duration', 'basePrice', 'inclusions',
  'availableSlots', 'soldCount',
] as const;

const fileInput = ref<HTMLInputElement | null>(null);
const imageBusy = ref(false);
const imageError = ref('');

const baseForm = ref<PackageInput | null>(null);
const theirValues = ref<Partial<Record<PackageField, unknown>>>({});
const mergeNotice = ref('');
const openedSnapshot = ref('');

function wholeNumber(value: unknown, label: string): string {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return `Enter ${label}: a whole number, 0 or more.`;
  return '';
}

const {
  errors,
  attempted,
  problems,
  touch,
  recheck,
  validateAll,
  placeServerErrors,
  reset: resetFieldErrors,
  fieldId,
  focusField,
} = useFieldErrors<PackageField>('package', FIELD_LABELS, {
  packageName: () => (form.packageName.trim() ? '' : 'Enter the package name.'),
  id: () => {
    const code = form.id.trim();
    if (!code) return 'Enter a package ID, such as PKG-120.';
    if (editingCode.value) return '';
    const taken = packages.value.find((p) => p.id.toLowerCase() === code.toLowerCase());
    return taken ? `${taken.id} is already used by ${taken.packageName}. Choose another ID.` : '';
  },
  destination: () => (form.destination.trim() ? '' : 'Enter the destination.'),
  basePrice: () => (Number.isFinite(form.basePrice) && form.basePrice >= 0 ? '' : 'Enter a price of zero or more.'),
  availableSlots: () => wholeNumber(form.availableSlots, 'the open slots'),
  soldCount: () => wholeNumber(form.soldCount, 'the sold slots'),
});

watch(form, recheck);

const editingImage = computed(
  () => packages.value.find((p) => p.id === editingCode.value)?.imageUrl ?? null,
);

const editingPackage = computed(
  () => packages.value.find((p) => p.id === editingCode.value) ?? null,
);

const destinationNames = computed(() => suggestions(packages.value.map((p) => p.destination)));

/** Seats on hold belong to bookings not confirmed yet, so the form counts them in the total but does not edit them. */
const heldSeats = computed(() => editingPackage.value?.reservedCount ?? 0);

const slotTotal = computed(() =>
  [form.availableSlots, form.soldCount, heldSeats.value].reduce<number>(
    (sum, value) => sum + (typeof value === 'number' && Number.isFinite(value) ? value : 0),
    0,
  ),
);

const slotTotalText = computed(() => {
  const total = `${count(slotTotal.value)} ${slotTotal.value === 1 ? 'slot' : 'slots'} in all`;
  return heldSeats.value > 0
    ? `${total}, ${count(heldSeats.value)} of them on hold for bookings not confirmed yet`
    : total;
});

/** A second package with the same name is allowed, but it is usually a slip. */
const sameNameNote = computed(() => {
  const name = form.packageName.trim().toLowerCase();
  if (!name) return '';
  const twin = packages.value.find((p) => p.packageName.toLowerCase() === name && p.id !== editingCode.value);
  return twin ? `${twin.id} already has this name. Check this is not the same package.` : '';
});

function snapshotForm(): string {
  const { revision: _revision, ...rest } = form;
  return JSON.stringify(rest);
}

const formDirty = computed(() => showForm.value && snapshotForm() !== openedSnapshot.value);

// A new package's unfinished form survives a reload or a closed tab.
const {
  restoredAt: draftRestoredAt,
  restore: restoreDraft,
  discard: discardDraft,
  startedLabel: draftStartedLabel,
} = useFormDraft<PackageInput>('package', {
  active: () => showForm.value && !editingCode.value,
  dirty: () => formDirty.value,
  snapshot: () => ({ ...form }),
});

function packageToInput(p: PackageRow): PackageInput {
  return {
    id: p.id,
    packageName: p.packageName,
    destination: p.destination,
    duration: p.duration ?? '',
    basePrice: p.basePrice,
    inclusions: p.inclusions ?? '',
    availableSlots: p.availableSlots,
    soldCount: p.soldCount,
    revision: p.revision,
  };
}

function replaceRow(updated: PackageRow) {
  const index = packages.value.findIndex((p) => p.id === updated.id);
  if (index >= 0) packages.value[index] = updated;
}

function replaceRowAndAdvanceDraft(updated: PackageRow, requestRevision: number) {
  replaceRow(updated);
  if (editingCode.value === updated.id && form.revision === requestRevision) {
    form.revision = updated.revision;
    if (baseForm.value) baseForm.value = { ...baseForm.value, revision: updated.revision };
  }
}

function conflictMessage(error: ApiError, noun: string): string {
  if (error.status !== 409) return Object.values(error.fields)[0] ?? error.message;
  if (error.code === 'stale_revision' || error.code === 'write_conflict') {
    return `This ${noun} changed while you were working. Review the refreshed record before saving again.`;
  }
  return Object.values(error.fields)[0] ?? error.message;
}

/** A copy of the photo on screen, so replacing or removing it can be undone. */
async function copyOfPhoto(url: string | null): Promise<File | null> {
  if (!url) return null;
  try {
    const response = await fetch(url, { credentials: 'include' });
    if (!response.ok) return null;
    const blob = await response.blob();
    const type = blob.type || 'image/jpeg';
    return new File([blob], `photo.${type.split('/')[1] ?? 'jpg'}`, { type });
  } catch {
    return null;
  }
}

/** Puts back the photo a package had before a change, or none if it had none. */
async function undoPhoto(code: string, previous: File | null) {
  const current = packages.value.find((p) => p.id === code);
  if (!current) return;
  try {
    const updated = previous
      ? await api.uploadPackageImage(code, previous, current.revision)
      : await api.removePackageImage(code, current.revision);
    replaceRowAndAdvanceDraft(updated, current.revision);
    historyVersion.value += 1;
    toast.success(previous ? 'The earlier photo is back' : 'Photo taken off again');
  } catch (error) {
    await load(false);
    toast.error(error instanceof ApiError && error.status === 409
      ? 'The package changed after that, so the photo could not be put back. Open it to change the photo by hand.'
      : 'Could not put the photo back. Check the connection, then change it by hand.');
  }
}

async function pickImage(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  const code = editingCode.value;
  const revision = form.revision;
  input.value = '';
  if (!file || !code || revision == null) return;

  imageError.value = '';
  imageBusy.value = true;
  const hadPhoto = !!editingImage.value;
  const previous = await copyOfPhoto(editingImage.value);
  try {
    replaceRowAndAdvanceDraft(await api.uploadPackageImage(code, file, revision), revision);
    historyVersion.value += 1;
    // Undo puts the earlier photo back, or takes the new one off if there was none.
    toast.success(hadPhoto ? 'Photo replaced' : 'Photo added', hadPhoto && !previous
      ? undefined
      : { action: undoAction(() => undoPhoto(code, previous)) });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      await mergeAfterConflict();
    }
    imageError.value =
      error instanceof ApiError
        ? error.fields.image ?? conflictMessage(error, 'package')
        : 'Could not upload that photo.';
  } finally {
    imageBusy.value = false;
  }
}

async function dropImage() {
  const code = editingCode.value;
  const revision = form.revision;
  if (!code || revision == null) return;

  imageError.value = '';
  imageBusy.value = true;
  const previous = await copyOfPhoto(editingImage.value);
  try {
    replaceRowAndAdvanceDraft(await api.removePackageImage(code, revision), revision);
    historyVersion.value += 1;
    toast.success('Photo removed', previous ? { action: undoAction(() => undoPhoto(code, previous)) } : undefined);
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      await mergeAfterConflict();
    }
    imageError.value = error instanceof ApiError ? conflictMessage(error, 'package') : 'Could not remove that photo.';
  } finally {
    imageBusy.value = false;
  }
}

function blank(): PackageInput {
  return {
    id: '',
    packageName: '',
    destination: '',
    duration: '',
    basePrice: 0,
    inclusions: '',
    availableSlots: 0,
    soldCount: 0,
    revision: null,
  };
}

function clearFormState() {
  formError.value = '';
  imageError.value = '';
  mergeNotice.value = '';
  prefillNotice.value = '';
  theirValues.value = {};
  pendingRecovery.value = null;
  resetFieldErrors();
}

function openForm() {
  resetNewForm();
  editingCode.value = null;
  baseForm.value = null;
  clearFormState();
  returnToDetail.value = false;
  detailOpen.value = false;
  openedSnapshot.value = snapshotForm();
  // An unfinished package from earlier comes back; its ID is checked again before saving.
  const kept = restoreDraft();
  if (kept) Object.assign(form, kept, { revision: null });
  showForm.value = true;
}

function resetNewForm() {
  Object.assign(form, blank());
  form.id = nextCode('PKG', packages.value.map((p) => p.id), 101);
}

/** Drops a restored draft and starts the form afresh. */
function startOver() {
  discardDraft();
  resetNewForm();
  resetFieldErrors();
  openedSnapshot.value = snapshotForm();
}

function openEdit(p: PackageRow) {
  Object.assign(form, packageToInput(p));
  editingCode.value = p.id;
  baseForm.value = packageToInput(p);
  clearFormState();
  openedSnapshot.value = snapshotForm();
  showForm.value = true;
}

function closeForm() {
  if (lightboxUrl.value) return;
  // Closing a new package's form on purpose lets its draft go.
  if (!editingCode.value) discardDraft();
  showForm.value = false;
  prefillNotice.value = '';
  if (returnToDetail.value && detailPackage.value) detailOpen.value = true;
  returnToDetail.value = false;
}

function openLightbox(p: PackageRow) {
  lightboxUrl.value = p.imageUrl;
  lightboxName.value = p.packageName;
}

function openPreviewLightbox() {
  lightboxUrl.value = editingImage.value;
  lightboxName.value = form.packageName;
}

function describeValue(key: PackageField, value: unknown): string {
  switch (key) {
    case 'basePrice':
      return peso(Number(value));
    case 'availableSlots':
    case 'soldCount':
      return count(Number(value));
    default:
      return value ? `“${String(value)}”` : 'blank';
  }
}

function theirNote(key: PackageField): string {
  if (!(key in theirValues.value)) return '';
  return `Saved meanwhile as ${describeValue(key, theirValues.value[key])}.`;
}

function useTheirs(key: PackageField) {
  if (!(key in theirValues.value)) return;
  (form as unknown as Record<string, unknown>)[key] = theirValues.value[key];
  const rest = { ...theirValues.value };
  delete rest[key];
  theirValues.value = rest;
}

function describeMerge(changed: readonly (keyof PackageInput)[], conflicts: readonly (keyof PackageInput)[]): string {
  const named = (keys: readonly (keyof PackageInput)[]) =>
    keys.filter((key): key is PackageField => key in FIELD_LABELS).map((key) => FIELD_LABELS[key as PackageField]);
  const taken = named(changed.filter((key) => !conflicts.includes(key)));
  const both = named(conflicts);
  const parts = ['This package was saved elsewhere while it was open here, by someone or by a booking.'];
  if (taken.length) parts.push(`The change to ${listNames(taken)} is now in this form.`);
  if (both.length) parts.push(`You both changed ${listNames(both)}: your value is kept, with the saved one shown beside it.`);
  parts.push('Your other changes are kept; save again when it looks right.');
  return parts.join(' ');
}

/** After a conflict, the latest saved package is merged into the form instead of replacing it. */
function applyMerge(): boolean {
  const saved = editingPackage.value;
  if (!saved || !baseForm.value) return false;
  const theirs = packageToInput(saved);
  const mine: PackageInput = { ...form };
  const { merged, changedByOthers, conflicts } = mergeDraft(baseForm.value, mine, theirs, MERGE_KEYS);
  Object.assign(form, merged, { revision: saved.revision });
  const shown = conflicts.filter((key) => key in FIELD_LABELS) as PackageField[];
  theirValues.value = Object.fromEntries(shown.map((key) => [key, (theirs as unknown as Record<string, unknown>)[key]]));
  mergeNotice.value = describeMerge(changedByOthers, conflicts);
  baseForm.value = theirs;
  formError.value = '';
  recheck();
  return true;
}

async function mergeAfterConflict(): Promise<boolean> {
  if (!await load(false)) {
    pendingRecovery.value = { kind: 'stale-edit' };
    formError.value = staleRecoveryError;
    return true;
  }
  if (applyMerge()) return true;
  formError.value = 'This package was not found after reloading. Refresh the page before making another change.';
  return true;
}

function openImport() {
  importFile.value = null;
  importPreviewData.value = null;
  importError.value = '';
  showImport.value = true;
}

async function pickImportFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  input.value = '';
  if (!file) return;
  importFile.value = file;
  importPreviewData.value = null;
  importError.value = '';
  importBusy.value = true;
  try {
    importPreviewData.value = await api.importPackagesPreview(file);
  } catch (e) {
    importError.value = e instanceof ApiError ? Object.values(e.fields)[0] ?? e.message : 'Could not read that file.';
    importFile.value = null;
  } finally {
    importBusy.value = false;
  }
}

async function commitImport() {
  const file = importFile.value;
  if (!file || importBusy.value) return;
  importBusy.value = true;
  importError.value = '';
  try {
    const result = await api.importPackagesCommit(file);
    await load();
    showImport.value = false;
    toast.success(result.imported + ' package' + (result.imported === 1 ? '' : 's') + ' imported');
  } catch (e) {
    importError.value = e instanceof ApiError ? Object.values(e.fields)[0] ?? e.message : 'Could not import the file.';
  } finally {
    importBusy.value = false;
  }
}

async function load(showErrorToast = true): Promise<boolean> {
  try {
    packages.value = await api.packages();
    void loadOutlook();
    return true;
  } catch {
    if (showErrorToast) toast.error('We could not load the packages. Please refresh and try again.');
    return false;
  } finally {
    loading.value = false;
  }
}

/** Puts a package back as it was before an edit, if nothing has changed it since. */
async function undoEdit(before: PackageRow, after: PackageRow) {
  try {
    await api.updatePackage(before.id, { ...packageToInput(before), revision: after.revision });
    await load(false);
    historyVersion.value += 1;
    toast.success(`${before.packageName} is back as it was`);
  } catch (e) {
    await load(false);
    toast.error(
      e instanceof ApiError && e.status === 409
        ? `${before.packageName} has changed since, so the edit could not be undone. Open it to change it by hand.`
        : 'Could not undo the edit. Check the connection, then change the package by hand.',
    );
  }
}

async function save() {
  if (saving.value) return;
  if (pendingRecovery.value) {
    formError.value = '';
    saving.value = true;
    try {
      await continuePendingRecovery();
    } finally {
      saving.value = false;
    }
    return;
  }

  formError.value = '';
  const found = validateAll();
  if (found.length > 0) {
    void focusField(found[0].key);
    return;
  }

  saving.value = true;
  const wasEditing = editingCode.value !== null;
  const before = editingPackage.value ? { ...editingPackage.value } : null;
  const name = form.packageName || 'Package';
  const payload: PackageInput = { ...form };
  try {
    const saved = editingCode.value
      ? await api.updatePackage(editingCode.value, payload)
      : await api.createPackage(payload);
    await load();
    pendingRecovery.value = null;
    historyVersion.value += 1;
    showForm.value = false;
    if (wasEditing && before) {
      toast.success(`Package ${name} saved`, { action: undoAction(() => undoEdit(before, saved)) });
      detailCode.value = saved.id;
      if (returnToDetail.value) detailOpen.value = true;
    } else {
      discardDraft();
      toast.success(`Package ${name} added`, {
        action: {
          label: 'Open',
          run: () => {
            detailCode.value = saved.id;
            detailOpen.value = true;
          },
        },
      });
    }
    returnToDetail.value = false;
  } catch (e) {
    if (!wasEditing && (!(e instanceof ApiError) || e.status >= 500 || e.status === 409)) {
      if (await recoverCreatedPackage(payload)) return;
    }
    if (e instanceof ApiError && e.status === 409) {
      if (editingCode.value && (e.code === 'stale_revision' || e.code === 'write_conflict') && await mergeAfterConflict()) return;
      await load();
    }
    if (e instanceof ApiError) {
      const unplaced = placeServerErrors(e.fields, {});
      if (problems.value.length > 0) void focusField(problems.value[0].key);
      formError.value = unplaced[0] ?? (problems.value.length > 0 ? '' : conflictMessage(e, 'package'));
    } else {
      formError.value = 'Could not reach the server, so nothing was saved. Your entries are still here; check the connection and save again.';
    }
  } finally {
    saving.value = false;
  }
}

function samePackage(saved: PackageRow, submitted: PackageInput): boolean {
  return saved.id === submitted.id
    && saved.packageName === submitted.packageName
    && saved.destination === submitted.destination
    && (saved.duration ?? '') === (submitted.duration ?? '')
    && saved.basePrice === submitted.basePrice
    && (saved.inclusions ?? '') === (submitted.inclusions ?? '')
    && saved.availableSlots === submitted.availableSlots
    && saved.soldCount === submitted.soldCount;
}

function applyCreatedPackageRecovery(payload: PackageInput): boolean {
  const saved = packages.value.find((p) => p.id === payload.id);
  if (!saved) return false;

  imageError.value = '';
  if (samePackage(saved, payload)) {
    showForm.value = false;
    toast.success(`Package ${saved.packageName} added`);
    return true;
  }

  Object.assign(form, packageToInput(saved));
  editingCode.value = saved.id;
  baseForm.value = packageToInput(saved);
  openedSnapshot.value = snapshotForm();
  formError.value = 'A package with this ID is already saved with different details. Review the saved package before changing it.';
  return true;
}

async function recoverCreatedPackage(payload: PackageInput): Promise<boolean> {
  if (!await load(false)) {
    pendingRecovery.value = { kind: 'create', payload };
    formError.value = createRecoveryError;
    return true;
  }
  return applyCreatedPackageRecovery(payload);
}

async function continuePendingRecovery(): Promise<boolean> {
  const pending = pendingRecovery.value;
  if (!pending) return false;

  if (!await load(false)) {
    formError.value = pending.kind === 'create' ? createRecoveryError : staleRecoveryError;
    return true;
  }

  pendingRecovery.value = null;
  if (pending.kind === 'create') {
    if (applyCreatedPackageRecovery(pending.payload)) return true;
    formError.value = 'The package was not found after reloading. Review the draft, then save again if it still needs to be created.';
    return true;
  }

  if (applyMerge()) return true;
  formError.value = 'The package was not found after reloading. Refresh the page before making another change.';
  return true;
}

const loadError = ref(false);

/** The first load failed: say so, rather than showing an empty list as if there were no records. */
async function retryLoad() {
  loadError.value = false;
  loading.value = true;
  if (!(await load())) loadError.value = true;
}

/** A link such as /packages?open=PKG-104 (from search or another page) opens that package. */
function openFromAddress() {
  const code = typeof route.query.open === 'string' ? route.query.open : '';
  if (!code) return;
  const p = packages.value.find((item) => item.id.toLowerCase() === code.toLowerCase());
  if (!p) {
    void router.replace({ query: { ...route.query, open: undefined } });
    return;
  }
  if (!(detailOpen.value && detailCode.value === p.id)) openDetail(p);
}

onMounted(async () => {
  void loadAlerts();
  if (!(await load())) {
    loadError.value = true;
    return;
  }
  openFromAddress();
  if (route.query.new === '1') {
    if (canManagePackages.value) openForm();
    void router.replace({ query: { ...route.query, new: undefined } });
  }
});

watch(() => route.query.open, (value) => {
  if (value && !loading.value) openFromAddress();
});

</script>

<style scoped>
.package-cell {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.package-thumb,
.package-thumb-space {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: var(--radius-md);
}

.package-thumb {
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background: var(--color-surface-sunken);
  cursor: zoom-in;
}

.package-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.package-names {
  display: grid;
  min-width: 0;
}

.place-name {
  display: block;
  overflow-wrap: anywhere;
  color: var(--color-text-primary);
}

/* How full each package is: sold in navy, on hold in amber, what is left in grey. */
.slots-cell {
  min-width: 200px;
}

.slot-text {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  margin-top: 6px;
  font-size: var(--text-sm);
  font-variant-numeric: lining-nums tabular-nums;
}

.slots-left {
  color: var(--color-text-primary);
  font-weight: 600;
}

.slots-left.tone-warning {
  color: var(--color-warning-ink);
}

.slots-left.tone-danger {
  color: var(--color-danger-ink);
}

.slot-detail {
  color: var(--color-text-muted);
}

/* The forecast's word on a package, in the model's teal with its mark, apart from the stock status dot. */
.demand-flag {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 4px;
  color: var(--color-model-ink);
  font-size: 12.5px;
  font-weight: 500;
  max-width: 24ch;
  line-height: 1.35;
}

.demand-flag :deep(svg) {
  flex: none;
  color: var(--color-model);
  font-size: 14px;
}

.record-item .demand-flag {
  max-width: none;
  margin-top: 1px;
}

.record-item .record-item-meta > span:first-child {
  white-space: normal;
}

.slot-line {
  display: block;
  padding: 4px 0 2px;
}

.slot-line .slot-meter {
  max-width: none;
  height: 4px;
}

.slot-total {
  margin-top: -6px;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-variant-numeric: lining-nums tabular-nums;
}

.image-row {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.image-preview {
  display: grid;
  place-items: center;
  flex: none;
  width: 132px;
  height: 84px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-sunken);
  overflow: hidden;
}

.image-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.image-preview-zoom {
  font: inherit;
  padding: 0;
  cursor: zoom-in;
}

.image-actions {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.image-hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.image-error {
  margin: 0;
  color: var(--color-danger-ink);
  font-size: var(--text-sm);
}
</style>
