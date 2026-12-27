<template>
  <AppShell title="Bookings">
    <section class="dss-page">
      <Drawer :open="showForm" :title="drawerTitle" :dirty="formDirty" @close="closeForm">
        <p v-if="formError" class="drawer-form-error" role="alert">{{ formError }}</p>
        <p v-if="mergeNotice" class="drawer-form-merge" role="status">{{ mergeNotice }}</p>
        <p v-if="!editing && draftRestoredAt" class="drawer-form-merge" role="status">
          Restored the booking you started {{ draftStartedLabel() }}.
          <button type="button" class="field-note-action" @click="startOver">
            Start over<template v-if="linkedPackage"> with {{ linkedPackage.packageName }}</template>
          </button>
        </p>
        <FormProblems :problems="attempted ? problems : []" @focus="focusField" />

        <p v-if="priceLocked" class="drawer-form-merge">
          This booking is confirmed, so its package, passengers and price are set. Ask an Admin or the Owner to change them, or use Rebook to move it to another package.
        </p>

        <fieldset class="booking-mode" :disabled="priceLocked">
          <legend class="section-label">Booking type</legend>
          <div class="booking-mode-options" role="radiogroup" aria-label="Booking type">
            <label class="booking-mode-option" :class="{ selected: form.mode === 'package' }">
              <input
                type="radio"
                name="booking-mode"
                value="package"
                :checked="form.mode === 'package'"
                @change="setMode('package')"
              />
              <span>Ready-made package</span>
            </label>
            <label class="booking-mode-option" :class="{ selected: form.mode === 'custom' }">
              <input
                type="radio"
                name="booking-mode"
                value="custom"
                :checked="form.mode === 'custom'"
                @change="setMode('custom')"
              />
              <span>Tailored (custom) trip</span>
            </label>
          </div>
        </fieldset>

        <div class="form-grid">
          <FormField v-if="editing" id="booking-code" label="Booking ID" wide v-slot="f">
            <input :id="f.id" :value="form.id" type="text" readonly />
          </FormField>

          <FormField
            :id="fieldId('client')"
            label="Client or agency partner"
            wide
            :error="errors.client"
            :note="theirNote('client') || duplicateNote"
            :note-action="theirNote('client') ? 'Use saved value' : undefined"
            @note-action="useTheirs('client')"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model.trim="form.client"
              maxlength="120"
              list="booking-client-names"
              autocomplete="off"
              required
              :aria-invalid="f.invalid ? 'true' : undefined"
              :aria-describedby="f.describedBy"
              @blur="touch('client')"
            />
            <datalist id="booking-client-names">
              <option v-for="name in clientNames" :key="name" :value="name"></option>
            </datalist>
          </FormField>

          <FormField
            v-if="form.mode === 'package'"
            :id="fieldId('packageId')"
            label="Package"
            wide
            :error="errors.packageId"
            :hint="packageHint"
            :note="theirNote('packageId')"
            :note-action="theirNote('packageId') ? 'Use saved value' : undefined"
            @note-action="useTheirs('packageId')"
            v-slot="f"
          >
            <select
              :id="f.id"
              v-model="form.packageId"
              required
              :disabled="priceLocked"
              :aria-invalid="f.invalid ? 'true' : undefined"
              :aria-describedby="f.describedBy"
              @change="onPackageChange"
            >
              <option v-if="!form.packageId" :value="null" disabled>Choose a package</option>
              <option v-for="choice in packageChoices" :key="choice.id" :value="choice.id" :disabled="choice.full">
                {{ choice.label }}
              </option>
            </select>
          </FormField>

          <template v-else>
            <FormField
              :id="fieldId('package')"
              label="Trip or quotation name"
              wide
              :error="errors.package"
              :note="theirNote('package')"
              :note-action="theirNote('package') ? 'Use saved value' : undefined"
              @note-action="useTheirs('package')"
              v-slot="f"
            >
              <input
                :id="f.id"
                v-model.trim="form.package"
                maxlength="120"
                placeholder="e.g. Coron island-hopping getaway"
                required
                :aria-invalid="f.invalid ? 'true' : undefined"
                :aria-describedby="f.describedBy"
                @blur="touch('package')"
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
                list="booking-destinations"
                autocomplete="off"
                placeholder="e.g. Coron, Palawan"
                required
                :aria-invalid="f.invalid ? 'true' : undefined"
                :aria-describedby="f.describedBy"
                @blur="touch('destination')"
              />
              <datalist id="booking-destinations">
                <option v-for="place in destinationNames" :key="place" :value="place"></option>
              </datalist>
            </FormField>
          </template>

          <FormField
            :id="fieldId('y')"
            label="Passengers"
            :error="errors.y"
            :hint="slotHint"
            :note="theirNote('y')"
            :note-action="theirNote('y') ? 'Use saved value' : undefined"
            @note-action="useTheirs('y')"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model.number="form.y"
              type="number"
              min="1"
              :max="slotLimit ?? undefined"
              step="1"
              inputmode="numeric"
              required
              :disabled="priceLocked"
              :aria-invalid="f.invalid ? 'true' : undefined"
              :aria-describedby="f.describedBy"
              @input="applyPackage"
              @blur="touch('y')"
            />
          </FormField>

          <FormField
            :id="fieldId('grossRevenue')"
            label="Total price"
            :error="errors.grossRevenue"
            :hint="priceHint"
            :note="theirNote('grossRevenue') || priceNote"
            :note-action="theirNote('grossRevenue') ? 'Use saved value' : undefined"
            @note-action="useTheirs('grossRevenue')"
            v-slot="f"
          >
            <input
              v-if="form.mode === 'package' && !selectedPackage"
              :id="f.id"
              disabled
              placeholder="Choose a package first"
            />
            <MoneyField
              v-else
              :id="f.id"
              v-model="form.grossRevenue"
              :disabled="priceLocked"
              :invalid="f.invalid"
              :described-by="f.describedBy"
              @blur="touch('grossRevenue')"
            />
          </FormField>

          <FormField
            :id="fieldId('ds')"
            label="Booking date"
            :error="errors.ds"
            :note="theirNote('ds') || dateNote"
            :note-action="theirNote('ds') ? 'Use saved value' : undefined"
            @note-action="useTheirs('ds')"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model="form.ds"
              type="date"
              required
              :aria-invalid="f.invalid ? 'true' : undefined"
              :aria-describedby="f.describedBy"
              @blur="touch('ds')"
            />
          </FormField>

          <FormField
            :id="fieldId('travelDate')"
            label="Travel date"
            :optional="!completing"
            :hint="!form.travelDate ? 'Required to complete the booking.' : ''"
            :error="errors.travelDate"
            :note="theirNote('travelDate')"
            :note-action="theirNote('travelDate') ? 'Use saved value' : undefined"
            @note-action="useTheirs('travelDate')"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model="form.travelDate"
              type="date"
              :required="completing"
              :min="form.ds || undefined"
              :aria-invalid="f.invalid ? 'true' : undefined"
              :aria-describedby="f.describedBy"
              @blur="touch('travelDate')"
            />
          </FormField>

          <FormField
            :id="fieldId('paymentStatus')"
            label="Payment status"
            :error="errors.paymentStatus"
            :hint="form.paymentStatus === 'Partially Paid' ? 'Only the status is saved. Check receipts for the amount paid.' : ''"
            :note="theirNote('paymentStatus')"
            :note-action="theirNote('paymentStatus') ? 'Use saved value' : undefined"
            @note-action="useTheirs('paymentStatus')"
            v-slot="f"
          >
            <select :id="f.id" v-model="form.paymentStatus" :aria-invalid="f.invalid || undefined" :aria-describedby="f.describedBy">
              <option value="Paid">Paid</option>
              <option value="Partially Paid">Partially paid</option>
              <option value="Pending">Pending</option>
            </select>
          </FormField>

          <FormField
            v-if="editing"
            :id="fieldId('bookingStatus')"
            label="Booking step"
            :error="errors.bookingStatus"
            :note="theirNote('bookingStatus')"
            :note-action="theirNote('bookingStatus') ? 'Use saved value' : undefined"
            @note-action="useTheirs('bookingStatus')"
            v-slot="f"
          >
            <select :id="f.id" v-model="form.bookingStatus" :aria-describedby="f.describedBy">
              <option v-for="step in statusOptions" :key="step" :value="step">{{ step }}</option>
            </select>
          </FormField>

          <p v-else class="initial-step">
            <strong>Starts as Pending</strong>
            {{ selectedPackage ? 'Saving puts the seats on hold.' : 'Mark as reserved after saving.' }}
          </p>

          <FormField
            :id="fieldId('notes')"
            label="Notes"
            optional
            wide
            :note="theirNote('notes')"
            :note-action="theirNote('notes') ? 'Use saved value' : undefined"
            @note-action="useTheirs('notes')"
            v-slot="f"
          >
            <input
              :id="f.id"
              v-model.trim="form.notes"
              maxlength="240"
              placeholder="Anything the team should know"
              :aria-describedby="f.describedBy"
            />
          </FormField>
        </div>

        <template #footer="{ requestClose }">
          <button class="secondary-button" type="button" :disabled="saving" @click="requestClose">Cancel</button>
          <button class="primary-button" type="button" :disabled="saving" @click="save">
            {{ saveLabel }}
          </button>
        </template>
      </Drawer>

      <Drawer :open="showImport" title="Import bookings from a file" @close="showImport = false">
        <p class="import-hint">
          Export the sheet as a CSV file with the columns date, client, package, destination,
          passengers, and revenue. Code, payment, status, staff, and notes are optional, and
          extra columns are ignored.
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
              <dt>Already in the system</dt>
              <dd>{{ count(importPreviewData.duplicates) }}</dd>
            </div>
            <div v-if="importPreviewData.skipped">
              <dt>Rows that could not be read</dt>
              <dd>{{ count(importPreviewData.skipped) }}</dd>
            </div>
            <div v-if="importPreviewData.from">
              <dt>Covers</dt>
              <dd>
                {{ importPreviewData.from }} to {{ importPreviewData.to }}
                ({{ importPreviewData.months }} month{{ importPreviewData.months === 1 ? '' : 's' }})
              </dd>
            </div>
            <div>
              <dt>Passengers</dt>
              <dd>{{ count(importPreviewData.passengers) }}</dd>
            </div>
            <div>
              <dt>Total revenue</dt>
              <dd>{{ peso(importPreviewData.totalRevenue) }}</dd>
            </div>
          </dl>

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
            Nothing is saved until you press import. Imported bookings are recorded as history
            and do not take slots from packages on sale today.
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
              ? 'Import ' + count(importable) + ' booking' + (importable === 1 ? '' : 's')
              : 'Nothing to import' }}
          </button>
        </template>
      </Drawer>

      <BookingDetail
        :open="detailOpen"
        :booking="detailBooking"
        :packages="packages"
        :today="businessToday"
        :can-manage="canManageRecords"
        :can-see-history="canSeeHistory"
        :history-version="historyVersion"
        :busy="detailBusy"
        :void-error="detailVoidError"
        :close-error="detailCloseError"
        :action-error="detailActionError"
        @close="detailOpen = false"
        @edit="editFromDetail"
        @add-travel-date="editFromDetail(true)"
        @mark-paid="quickUpdate('paid')"
        @advance="advanceFromDetail"
        @open="openByCode"
        @cancel-booking="cancelFromDetail"
        @rebook="rebookFromDetail"
        @reopen="reopenFromDetail"
        @refund="refundFromDetail"
        @void="voidFromDetail"
        @restore="restoreFromDetail"
      />

      <MonthAgainstForecast
        v-if="!loading && businessToday"
        :recorded="monthToDate"
        :recorded-bookings="bookingsThisMonth"
        :today="businessToday"
      />

      <div v-if="loading" class="content-panel">
        <Skeleton :rows="8" />
      </div>

      <div v-else-if="loadError" class="content-panel load-error" role="alert">
        <p class="load-error-title">The bookings could not be loaded</p>
        <p class="load-error-text">Check the connection, then try again. Nothing has been changed.</p>
        <button class="secondary-button" type="button" @click="retryLoad">Try again</button>
      </div>
      <EmptyState
        v-else-if="!bookings.length"
        title="No bookings yet"
        message="Record your first booking or quotation to start tracking passengers and revenue."
      >
        <template #action>
          <button class="primary-button" type="button" aria-keyshortcuts="N" @click="openForm">Add booking</button>
          <button class="secondary-button" type="button" @click="openImport">
            <UiIcon name="upload" />
            Import from a file
          </button>
        </template>
      </EmptyState>

      <section v-else class="content-panel ledger" aria-label="Bookings">
        <!-- 1. Find: search, the period and the package, in one row -->
        <LedgerTools :stacked="stacked">
          <template #search>
            <SearchField v-model="filters.q" placeholder="Search client, trip or ID" />
            <!-- Phones have no column headings to sort by, so the order is a small picker beside the search. -->
            <span v-if="stacked" class="ledger-tools-end">
              <button v-if="selecting" class="table-link" type="button" @click="toggleSelecting">
                Done<span class="visually-hidden"> selecting</span>
              </button>
              <label class="records-sort ledger-sort" :title="`Order: ${sortLabel}`">
                <span class="visually-hidden">Sort bookings</span>
                <UiIcon name="sort" />
                <select v-model="filters.sort">
                  <option v-for="option in sortOptions" :key="option.key" :value="option.key">{{ option.label }}</option>
                </select>
              </label>
            </span>
          </template>
          <template #period>
            <PeriodSelect
              v-model:period="periodKey"
              v-model:from="filters.from"
              v-model:to="filters.to"
              :today="businessToday"
              :earliest="earliestDate"
              :latest="latestDate"
              custom-dates-only
            />
          </template>
          <template #package>
            <label class="ledger-pick" :class="{ 'is-set': filters.pkg !== '' }">
              <span class="visually-hidden">Package</span>
              <UiIcon name="ticket" class="ledger-pick-icon" />
              <select v-model="filters.pkg">
                <option value="">Any package</option>
                <option v-for="option in packageOptions" :key="option.id" :value="option.id">{{ option.label }}</option>
              </select>
            </label>
          </template>
          <template #actions>
            <ListActions :items="menuItems" add-label="Add booking" @add="openForm" />
          </template>
        </LedgerTools>

        <!-- 2. What the bookings on show add up to, and where they stand. Both follow every filter above.
             Each figure has its own action as a button, and the step cards are the step filter. In each
             tile the action comes last, so a screen reader says the figure before the button that changes it. -->
        <div class="ledger-summary">
          <div class="ledger-stats" aria-live="polite">
            <div class="ledger-stat">
              <span class="ledger-stat-label">Booked revenue</span>
              <strong class="ledger-stat-figure">{{ peso(activeRevenue) }}</strong>
              <span class="ledger-stat-note ledger-stat-parts">
                <span>{{ countLabel(active.length) }}</span><span class="ledger-stat-sep">·</span><span>{{ paxLabel(activePassengers) }}</span>
                <template v-if="notCounted"><span class="ledger-stat-sep">·</span><span>{{ count(notCounted) }} not counted</span></template>
              </span>
              <span class="ledger-stat-action">
                <button v-if="isFiltered" class="ledger-chip" type="button" @click="clearFilters">
                  <UiIcon name="close" />Clear filters
                </button>
              </span>
            </div>
            <div class="ledger-stat" :class="{ 'is-active': unpaidOnly }">
              <span class="ledger-stat-label">Payment follow-up</span>
              <strong class="ledger-stat-figure">{{ countLabel(unpaidInView.length) }}</strong>
              <span v-if="unpaidInView.length" class="ledger-stat-note payment-note">
                <span>{{ peso(unpaidValue) }} in booked value</span>
                <span>Partial amounts aren’t tracked.</span>
              </span>
              <span v-else class="ledger-stat-note">{{ active.length ? 'All paid' : 'No bookings to check' }}</span>
              <span class="ledger-stat-action">
                <button v-if="unpaidOnly" class="ledger-chip" type="button" @click="filters.payment = ''">
                  <UiIcon name="close" />Show all
                </button>
                <button
                  v-else-if="unpaidInView.length"
                  class="ledger-chip is-accent"
                  type="button"
                  @click="filters.payment = 'unpaid'"
                >
                  <UiIcon name="wallet" />Show unpaid
                </button>
              </span>
            </div>
          </div>

          <div class="ledger-split" role="group" aria-label="Revenue by booking step">
            <button
              v-for="s in stepTotals"
              :key="s.step"
              type="button"
              class="split-card"
              :class="{ 'is-dim': filters.step !== '' && filters.step !== s.step, 'is-zero': s.count === 0 }"
              :aria-pressed="filters.step === s.step"
              :disabled="s.count === 0 && filters.step !== s.step"
              :title="
                filters.step === s.step
                  ? `Showing ${s.label.toLowerCase()} bookings only. Click again for every step.`
                  : `${s.label}: ${countLabel(s.count)}, ${peso(s.revenue)}, ${s.share}% of the revenue shown`
              "
              @click="filters.step = filters.step === s.step ? '' : s.step"
            >
              <span class="split-name">{{ s.label }}</span>
              <span class="split-share">
                <UiIcon v-if="filters.step === s.step" name="close" class="split-clear" />
                <template v-else>{{ s.revenue > 0 && s.share === 0 ? '<1' : s.share }}%</template>
              </span>
              <span class="split-amount">{{ pesoCompact(s.revenue) }}</span>
              <span class="split-track" aria-hidden="true">
                <span class="split-fill" :style="{ width: `${s.share}%` }"></span>
              </span>
            </button>
          </div>
        </div>

        <!-- 3. Recent bookings first, with a summary of each other month. -->
        <template v-if="matching.length">
          <div v-if="stacked" class="ledger-months">
            <section
              v-for="section in listedSections"
              :key="section.key"
              class="ledger-month"
              :class="{ 'is-open': monthShown(section) }"
            >
              <button
                v-if="section.label && section.summary"
                type="button"
                class="month-bar"
                :aria-expanded="monthShown(section)"
                @click="toggleMonth(section.key)"
              >
                <UiIcon name="chevron-right" class="month-bar-chevron" />
                <span class="month-bar-text">
                  <span class="month-bar-name">{{ section.label }}</span>
                  <span class="month-bar-meta">{{ countLabel(section.summary.count) }} · {{ count(section.summary.passengers) }} pax</span>
                </span>
                <!-- The month's revenue, with any still unpaid under it, so each side of the line stays whole. -->
                <span class="month-bar-end">
                  <span class="month-bar-total"><span class="visually-hidden">Revenue </span>{{ peso(section.summary.revenue) }}</span>
                  <span v-if="section.summary.unpaid" class="month-bar-flag">{{ section.summary.unpaid }} unpaid</span>
                </span>
              </button>
              <ul v-if="monthShown(section)" class="record-list">
                <li v-for="b in section.items" :key="b.id">
                  <button
                    class="record-item"
                    :class="{ 'is-voided': !isCounted(b), selectable: selecting, 'is-selected': selected.has(b.id) }"
                    type="button"
                    :aria-pressed="selecting ? selected.has(b.id) : undefined"
                    :disabled="selecting && !isCounted(b)"
                    @click="selecting ? toggle(b) : openDetail(b)"
                  >
                    <span v-if="selecting" class="record-check" aria-hidden="true">
                      <UiIcon v-if="selected.has(b.id)" name="check" :stroke-width="2.6" />
                    </span>
                    <span class="record-item-top">
                      <span class="record-item-title">{{ b.client }}</span>
                      <span class="record-item-figure"><span class="visually-hidden">Booked value </span>{{ peso(b.grossRevenue) }}</span>
                    </span>
                    <span class="booking-states">
                      <span class="record-badge" :class="badge(bookingLabel(b))">Booking {{ bookingLabel(b).toLowerCase() }}</span>
                      <span class="record-badge" :class="badge(b.paymentStatus)">Payment {{ stateLabel(b.paymentStatus).toLowerCase() }}</span>
                    </span>
                    <span class="record-item-sub">{{ tripLabel(b) }}</span>
                    <span class="record-item-meta">
                      <span>Booked {{ dateLabel(b.ds) }} · {{ b.id }} · {{ b.y }} pax</span>
                    </span>
                  </button>
                </li>
              </ul>
            </section>
          </div>

          <div v-else class="dss-table-frame">
            <table class="dss-table records-table bookings-table">
              <colgroup>
                <col class="col-select" />
                <col class="col-date" />
                <col class="col-client" />
                <col class="col-trip" />
                <col class="col-pax" />
                <col class="col-revenue" />
                <col class="col-payment" />
                <col class="col-status" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" class="select-cell">
                    <input
                      type="checkbox"
                      :checked="allShownSelected"
                      :indeterminate.prop="someShownSelected && !allShownSelected"
                      :disabled="selectableShown.length === 0"
                      :aria-label="`Select all ${selectableShown.length} bookings shown`"
                      @change="toggleAllShown"
                    />
                  </th>
                  <SortHeader label="Date" full-label="Booking date" field="date" :sort="filters.sort" @sort="sortBy" />
                  <SortHeader label="Client" field="client" :sort="filters.sort" @sort="sortBy" />
                  <th scope="col">Trip</th>
                  <SortHeader label="Pax" full-label="Passengers" field="pax" align="right" :sort="filters.sort" @sort="sortBy" />
                  <SortHeader label="Revenue" field="revenue" align="right" :sort="filters.sort" @sort="sortBy" />
                  <th scope="col">Payment</th>
                  <th scope="col">Booking step</th>
                </tr>
              </thead>
              <tbody
                v-for="section in listedSections"
                :key="section.key"
                :class="{ 'is-open': monthShown(section), 'is-month': !!section.label }"
              >
                <!-- A month has two totals, passengers and revenue, so "Total" is said once, just before them. -->
                <tr v-if="section.label && section.summary" class="month-bar-row" @click="toggleMonth(section.key)">
                  <th scope="rowgroup" colspan="4">
                    <span class="month-bar-head">
                      <span class="month-bar-lead">
                        <button
                          type="button"
                          class="month-bar-toggle"
                          :aria-expanded="monthShown(section)"
                          @click.stop="toggleMonth(section.key)"
                        >
                          <UiIcon name="chevron-right" class="month-bar-chevron" />
                          <span class="month-bar-name">{{ section.label }}</span>
                        </button>
                        <span class="count-badge">{{ countLabel(section.summary.count) }}</span>
                      </span>
                      <span class="month-bar-label">Total</span>
                    </span>
                  </th>
                  <td class="num month-bar-total">{{ count(section.summary.passengers) }}<span class="visually-hidden"> passengers</span></td>
                  <td class="num month-bar-total">{{ peso(section.summary.revenue) }}</td>
                  <td>
                    <span v-if="section.summary.unpaid" class="record-badge status-pending">{{ section.summary.unpaid }} unpaid</span>
                  </td>
                  <td></td>
                </tr>
                <template v-if="monthShown(section)">
                  <tr
                    v-for="b in section.items"
                    :key="b.id"
                    class="record-row"
                    :class="{ 'is-voided': !isCounted(b), 'is-selected': selected.has(b.id) }"
                    @click="openDetail(b)"
                  >
                    <td class="select-cell" @click.stop>
                      <input
                        type="checkbox"
                        :checked="selected.has(b.id)"
                        :disabled="!isCounted(b)"
                        :aria-label="`Select booking ${b.id}, ${b.client}`"
                        @click="onCheck(b, $event)"
                      />
                    </td>
                    <td class="cell-date">
                      {{ formatDay(b.ds) }}<span v-if="!byDate" class="row-subtext">{{ b.ds.slice(0, 4) }}</span>
                    </td>
                    <td>
                      <button
                        class="row-open"
                        type="button"
                        :aria-label="`${b.client}, ${b.id}, booking ${bookingLabel(b).toLowerCase()}, payment ${stateLabel(b.paymentStatus).toLowerCase()}`"
                        @click.stop="openDetail(b)"
                      >{{ b.client }}</button>
                      <span class="row-subtext">
                        <span class="row-id">{{ b.id }}</span><span v-if="b.voided" class="voided-tag" :title="b.voidReason ?? ''">Voided</span>
                      </span>
                    </td>
                    <td>
                      <span class="trip-name">{{ b.package }}</span>
                      <span class="row-subtext">
                        {{ b.destination }}<span v-if="isTailored(b)" class="kind-tag">Tailored</span>
                      </span>
                    </td>
                    <td class="num">{{ b.y }}</td>
                    <td class="num"><strong>{{ peso(b.grossRevenue) }}</strong></td>
                    <td><span class="record-badge" :class="badge(b.paymentStatus)">{{ stateLabel(b.paymentStatus) }}</span></td>
                    <td><span class="record-badge" :class="badge(bookingLabel(b))">{{ bookingLabel(b) }}</span></td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>

          <ListFooter
            v-if="byDate"
            :shown="listedSections.length"
            :total="sections.length"
            :page-size="MONTH_PAGE"
            noun="months"
            @more="monthLimit += MONTH_PAGE"
            @all="monthLimit = sections.length"
          />
          <ListFooter
            v-else
            :shown="shown"
            :total="total"
            :page-size="PAGE"
            noun="bookings"
            @more="loadMore"
            @all="showAll"
          />

          <SelectionBar :count="selectedBookings.length" :detail="selectionDetail" @clear="clearSelection">
            <button
              class="primary-button compact-button"
              type="button"
              :disabled="bulkBusy !== '' || selectedUnpaid.length === 0"
              @click="bulkUpdate('paid')"
            >
              <UiIcon name="wallet" />
              {{ bulkBusy === 'paid' ? 'Saving…' : selectedUnpaid.length ? `Mark ${selectedUnpaid.length} as paid` : 'All paid' }}
            </button>
            <button
              class="secondary-button compact-button"
              type="button"
              :disabled="bulkBusy !== '' || selectedReserved.length === 0"
              @click="bulkUpdate('confirm')"
            >
              <UiIcon name="check" />
              {{ bulkBusy === 'confirm' ? 'Saving…' : selectedReserved.length ? `Confirm ${selectedReserved.length}` : 'None reserved' }}
            </button>
          </SelectionBar>
        </template>

        <!-- Nothing to list. A period with no bookings at all says so and where the latest ones are,
             so an empty "This month" does not look like a fault. -->
        <div v-else class="records-empty">
          <template v-if="periodEmpty">
            <strong>Nothing recorded for {{ describeRange(range) }}</strong>
            <span>The latest booking is from {{ formatDate(latestDate) }}.</span>
            <span class="records-empty-actions">
              <button class="ledger-chip is-accent" type="button" @click="showLatestMonth">
                <UiIcon name="calendar" />Show {{ latestMonthTitle }}
              </button>
              <button class="ledger-chip" type="button" @click="periodKey = 'all'">Show any time</button>
            </span>
          </template>
          <template v-else>
            <strong>No bookings match</strong>
            <span>Try a different search, step, package or period.</span>
            <span class="records-empty-actions">
              <button class="ledger-chip" type="button" @click="clearFilters"><UiIcon name="close" />Clear filters</button>
            </span>
          </template>
        </div>
      </section>
    </section>
  </AppShell>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppShell from '../components/AppShell.vue';
import type { ActionMenuItem } from '../components/ActionMenu.vue';
import LedgerTools from '../components/LedgerTools.vue';
import ListActions from '../components/ListActions.vue';
import BookingDetail, { type BookingBusy } from '../components/BookingDetail.vue';
import Drawer from '../components/Drawer.vue';
import Skeleton from '../components/Skeleton.vue';
import EmptyState from '../components/EmptyState.vue';
import SearchField from '../components/SearchField.vue';
import ListFooter from '../components/ListFooter.vue';
import SelectionBar from '../components/SelectionBar.vue';
import PeriodSelect from '../components/PeriodSelect.vue';
import SortHeader from '../components/SortHeader.vue';
import UiIcon from '../components/UiIcon.vue';
import MoneyField from '../components/MoneyField.vue';
import FormField from '../components/FormField.vue';
import FormProblems from '../components/FormProblems.vue';
import MonthAgainstForecast from '../components/forecast/MonthAgainstForecast.vue';
import { invalidateForecast } from '../composables/useForecast';
import { usePaged } from '../composables/usePaged';
import { undoAction, useToast } from '../composables/useToast';
import { useMediaQuery } from '../composables/useMediaQuery';
import { useQueryState } from '../composables/useQueryState';
import { useFieldErrors } from '../composables/useFieldErrors';
import { useFormDraft } from '../composables/useDraft';
import { useAuth } from '../stores/auth';
import { canAccess, canManage } from '../nav';
import { BOOKING_STEPS, completeBlock, isCounted, isPriceLocked, nextStep, statusChoices } from '../bookingFlow';
import { api, ApiError, type Booking, type BookingAction, type BookingInput, type ImportPreview, type PackageOption } from '../api';
import { count, peso, pesoCompact, stateLabel } from '../format';
import {
  describeRange,
  formatDate,
  formatDay,
  inRange,
  isIsoDate,
  isPeriodKey,
  matchingPeriod,
  monthKey,
  monthOf,
  monthTitle,
  resolvePeriod,
  type PeriodKey,
} from '../periods';
import { compareText, monthKeys, monthSections, nextSort, singleSection, sortParts, type SortDirection } from '../listing';
import { isAfter, listNames, mergeDraft, nextCode, suggestions } from '../records';
import { rememberRecent } from '../recents';

type BookingMode = 'package' | 'custom';
type BookingForm = BookingInput & { mode: BookingMode };
type BookingRecovery = { kind: 'create'; payload: BookingInput } | { kind: 'stale-edit' };

const PAGE = 50;

const toast = useToast();
const route = useRoute();
const router = useRouter();
const { state: auth } = useAuth();

const bookings = ref<Booking[]>([]);
const packages = ref<PackageOption[]>([]);
const loading = ref(true);
const showForm = ref(false);
const saving = ref(false);
const formError = ref('');
const editing = ref(false);
const originalCode = ref('');
const drawerTitle = ref('New booking');
// Set when the form was opened from a booking's panel, so closing the form goes back to it.
const returnToDetail = ref(false);

// Set once someone has been told the price is far above the usual, so the next save confirms it.
const confirmUnusual = ref(false);
// Set when the server finds the same booking already recorded; saving again keeps both.
const duplicateNote = ref('');
// The server's own wording, when it queried the price before the form did.
const serverUnusual = ref('');

const showImport = ref(false);
const importFileInput = ref<HTMLInputElement | null>(null);
const importFile = ref<File | null>(null);
const importPreviewData = ref<ImportPreview | null>(null);
const importBusy = ref(false);
const importError = ref('');

const importable = computed(() => {
  const p = importPreviewData.value;
  return p ? Math.max(0, p.valid - p.duplicates) : 0;
});

const pendingRecovery = ref<BookingRecovery | null>(null);
const createRecoveryError = 'Could not confirm whether this booking was saved. Check your connection, then try again before changing this form.';
const staleRecoveryError = 'Could not reload the latest booking after a conflict. Check your connection, then try again before saving.';

const businessToday = ref('');
const businessDateError = 'Could not load the business date. Refresh and try again.';
const form = reactive<BookingForm>(blank());

// The booking panel
const detailOpen = ref(false);
const detailCode = ref<string | null>(null);
const detailBooking = computed(() => bookings.value.find((b) => b.id === detailCode.value) ?? null);
const detailBusy = ref<BookingBusy>('');
const detailVoidError = ref('');
const detailCloseError = ref('');
const detailActionError = ref('');
const historyVersion = ref(0);
// The change history comes from the activity log, which Owner and Admin can read.
const canSeeHistory = computed(() => canAccess(auth.user?.role, '/reports'));
const canManageRecords = computed(() => canManage(auth.user?.role));

// The list's options sit in its toolbar, as on Expenses: the file in and out, the bookings that
// never count (listed only when asked for), and folding the months.
const menuItems = computed<ActionMenuItem[]>(() => {
  const items: ActionMenuItem[] = [
    {
      label: 'Export bookings',
      hint: 'Every booking as a CSV file, voided ones marked',
      icon: 'download',
      href: '/api/export/bookings.csv',
    },
    { label: 'Import from a file', hint: 'Add bookings from a CSV sheet', icon: 'upload', run: openImport },
  ];
  if (showClosed.value) {
    items.push({ label: 'Hide cancelled and rebooked', hint: 'They never count towards a total', icon: 'close', run: () => (filters.closed = '') });
  } else if (closedInScope.value > 0) {
    items.push({
      label: `Show cancelled and rebooked (${count(closedInScope.value)})`,
      hint: 'List them too; they still do not count towards a total',
      icon: 'close',
      run: () => (filters.closed = '1'),
    });
  }
  if (showVoided.value) {
    items.push({ label: 'Hide voided bookings', hint: 'Voided bookings never count towards a total', icon: 'void', run: () => (filters.voided = '') });
  } else if (voidedInScope.value > 0) {
    items.push({
      label: `Show voided bookings (${count(voidedInScope.value)})`,
      hint: 'List them too; they still do not count towards a total',
      icon: 'void',
      run: () => (filters.voided = '1'),
    });
  }
  if (stacked.value && !selecting.value && bookings.value.length) {
    items.push({ label: 'Select bookings', hint: 'Tick several to mark them paid or confirm them at once', icon: 'check', run: toggleSelecting });
  }
  if (byDate.value && allMonths.value.length > 1) {
    if (anyOpen.value) items.push({ label: 'Fold all months', hint: 'One line a month, with its totals', icon: 'chevron-right', run: foldAll });
    if (anyFolded.value) items.push({ label: 'Open all months', hint: 'Show every booking', icon: 'chevron-down', run: openAll });
  }
  return items;
});

// ----- Filters, kept in the address -----

const sortOptions = [
  { key: 'date-desc', label: 'Newest first' },
  { key: 'date-asc', label: 'Oldest first' },
  { key: 'revenue-desc', label: 'Highest revenue' },
  { key: 'revenue-asc', label: 'Lowest revenue' },
  { key: 'pax-desc', label: 'Most passengers' },
  { key: 'pax-asc', label: 'Fewest passengers' },
  { key: 'client-asc', label: 'Client A to Z' },
  { key: 'client-desc', label: 'Client Z to A' },
];

const firstDirection: Record<string, SortDirection> = { date: 'desc', client: 'asc', pax: 'desc', revenue: 'desc' };

const filters = useQueryState(
  { q: '', payment: '', step: '', pkg: '', period: 'all', from: '', to: '', closed: '', voided: '', sort: 'date-desc' },
  {
    // Unpaid matches what Home counts: every booking that counts and is not fully paid.
    payment: (value) => value === 'unpaid',
    step: (value) => BOOKING_STEPS.includes(value),
    pkg: (value) => value.length <= 40,
    period: isPeriodKey,
    from: isIsoDate,
    to: isIsoDate,
    closed: (value) => value === '1',
    voided: (value) => value === '1',
    sort: (value) => sortOptions.some((option) => option.key === value),
  },
);

const periodKey = computed<PeriodKey>({
  get: () => (isPeriodKey(filters.period) ? filters.period : 'all'),
  set: (value) => {
    filters.period = value;
    if (value !== 'custom') {
      filters.from = '';
      filters.to = '';
    }
  },
});

const unpaidOnly = computed(() => filters.payment === 'unpaid');
const showVoided = computed(() => filters.voided === '1');
const showClosed = computed(() => filters.closed === '1');
const stacked = useMediaQuery('(max-width: 860px)');

const range = computed(() => resolvePeriod(periodKey.value, businessToday.value, filters.from, filters.to));

const searched = computed(() => {
  const term = filters.q.trim().toLowerCase();
  return bookings.value.filter((b) => {
    if (!inRange(b.ds, range.value)) return false;
    if (!term) return true;
    return [b.client, b.package, b.destination, b.id].some((field) => (field ?? '').toLowerCase().includes(term));
  });
});

/** The bookings in the period, search and package chosen, whatever their state. */
const scoped = computed(() => searched.value.filter((b) => !filters.pkg || b.packageId === filters.pkg));

// What the list's menu offers to show: only the voided, cancelled and rebooked bookings the other
// filters would let through, so its number is what appears when it is picked.
const voidedInScope = computed(() => scoped.value.filter((b) => b.voided).length);
const closedInScope = computed(() => scoped.value.filter((b) => b.closed && !b.voided).length);

// Every package in the system, plus the one in the address if it is not listed (say, an old link).
const packageOptions = computed(() => {
  const options = packages.value.map((p) => ({ id: p.id, label: p.packageName }));
  if (filters.pkg && !options.some((o) => o.id === filters.pkg)) {
    const known = bookings.value.find((b) => b.packageId === filters.pkg);
    options.push({ id: filters.pkg, label: known?.package || filters.pkg });
  }
  return options;
});

/** The bookings in the period, search and package chosen: cancelled, rebooked and voided ones only when asked for. */
const pool = computed(() => scoped.value.filter((b) => (b.voided ? showVoided.value : b.closed ? showClosed.value : true)));

function isUnpaid(b: Booking): boolean {
  return isCounted(b) && b.paymentStatus !== 'Paid';
}

// Where the revenue on show stands, step by step. Shares are worked out before the step filter, so
// picking a step does not make it 100%. Every step keeps its card, in order, so the row never shifts;
// one with no bookings on show reads ₱0.
const stepTotals = computed(() => {
  const counted = pool.value.filter((b) => isCounted(b) && (!unpaidOnly.value || isUnpaid(b)));
  const sum = counted.reduce((total, b) => total + b.grossRevenue, 0);
  return BOOKING_STEPS.map((step) => {
    const items = counted.filter((b) => b.bookingStatus === step);
    const revenue = items.reduce((total, b) => total + b.grossRevenue, 0);
    return { step, label: stateLabel(step), count: items.length, revenue, share: sum > 0 ? Math.round((revenue / sum) * 100) : 0 };
  });
});

const matching = computed(() =>
  pool.value.filter((b) => (!filters.step || b.bookingStatus === filters.step) && (!unpaidOnly.value || isUnpaid(b))),
);

// Revenue is gross booking revenue with voided, cancelled and rebooked bookings left out, the same
// figure Home and Reports use. They can be listed, but they never count.
const active = computed(() => matching.value.filter(isCounted));
const activePassengers = computed(() => active.value.reduce((sum, b) => sum + b.y, 0));
const activeRevenue = computed(() => active.value.reduce((sum, b) => sum + b.grossRevenue, 0));
// The booked value of bookings not yet fully paid. Part-payments are not recorded, so this is
// the bookings' value, not the balance still owed.
const unpaidInView = computed(() => active.value.filter(isUnpaid));
const unpaidValue = computed(() => unpaidInView.value.reduce((sum, b) => sum + b.grossRevenue, 0));
/** Cancelled, rebooked or voided bookings on the list (when asked for); they never count towards a total. */
const notCounted = computed(() => matching.value.length - active.value.length);

// This month's bookings so far, only those that count, for the forecast band.
const activeThisMonth = computed(() => {
  const month = businessToday.value.slice(0, 7);
  return month ? bookings.value.filter((b) => isCounted(b) && b.ds.startsWith(month)) : [];
});
const monthToDate = computed(() => activeThisMonth.value.reduce((sum, b) => sum + b.grossRevenue, 0));
const bookingsThisMonth = computed(() => activeThisMonth.value.length);

const sorted = computed(() => {
  const { field, direction } = sortParts(filters.sort);
  const sign = direction === 'asc' ? 1 : -1;
  return [...matching.value].sort((a, b) => {
    let order = 0;
    if (field === 'client') order = compareText(a.client, b.client);
    else if (field === 'pax') order = a.y - b.y;
    else if (field === 'revenue') order = a.grossRevenue - b.grossRevenue;
    if (order === 0) order = a.ds < b.ds ? -1 : a.ds > b.ds ? 1 : a.backendId - b.backendId;
    return order * sign;
  });
});

const { visible, total, shown, loadMore, showAll } = usePaged(sorted, PAGE);

const byDate = computed(() => sortParts(filters.sort).field === 'date');

interface MonthTotals {
  count: number;
  passengers: number;
  revenue: number;
  unpaid: number;
}

function totalsOf(items: Booking[]): MonthTotals {
  const counted = items.filter(isCounted);
  return {
    count: counted.length,
    passengers: counted.reduce((sum, b) => sum + b.y, 0),
    revenue: counted.reduce((sum, b) => sum + b.grossRevenue, 0),
    unpaid: counted.filter(isUnpaid).length,
  };
}

// Date order groups the bookings by month. Other sorts page through the list fifty at a time.
const sections = computed(() =>
  byDate.value
    ? monthSections(sorted.value, sorted.value, (b) => b.ds, totalsOf)
    : singleSection<Booking, MonthTotals>(visible.value),
);

// ----- Folding months (kept for this visit only) -----

// A year of months at a time; the rest are a click away, so a long history stays a short list.
const MONTH_PAGE = 12;
const monthLimit = ref(MONTH_PAGE);
const listedSections = computed(() => (byDate.value ? sections.value.slice(0, monthLimit.value) : sections.value));

/** What the user chose for a month: open (true) or folded (false). A month with no choice follows `autoOpen`. */
const monthChoices = reactive(new Map<string, boolean>());
const allMonths = computed(() => (byDate.value ? monthKeys(sorted.value, (b) => b.ds) : []));

// A short result opens in full. Longer lists show the first month in the chosen order.
const autoOpen = computed(
  () =>
    allMonths.value.length <= 1 ||
    matching.value.length <= 12 ||
    (filters.q.trim() !== '' && matching.value.length <= PAGE),
);

function isOpen(key: string): boolean {
  return monthChoices.get(key) ?? (autoOpen.value || key === allMonths.value[0]);
}

/** Whether a section's bookings are on show; a list not in date order has no months to fold. */
function monthShown(section: { key: string; label: string | null }): boolean {
  return !section.label || isOpen(section.key);
}

const anyOpen = computed(() => allMonths.value.some((key) => isOpen(key)));
const anyFolded = computed(() => allMonths.value.some((key) => !isOpen(key)));

function toggleMonth(key: string) {
  monthChoices.set(key, !isOpen(key));
}

function foldAll() {
  for (const key of allMonths.value) monthChoices.set(key, false);
}

function openAll() {
  for (const key of allMonths.value) monthChoices.set(key, true);
}

// A new search or filter starts again from the default, so nothing found sits in a month folded earlier.
watch(
  () => [filters.q, filters.period, filters.from, filters.to, filters.step, filters.pkg, filters.payment, filters.closed, filters.voided],
  () => {
    monthChoices.clear();
    monthLimit.value = MONTH_PAGE;
  },
);

function countLabel(n: number): string {
  return `${count(n)} ${n === 1 ? 'booking' : 'bookings'}`;
}

/** Passengers in full where there is room; phones say "pax", as a booking's own line does. */
function paxLabel(n: number): string {
  return stacked.value ? `${count(n)} pax` : `${count(n)} ${n === 1 ? 'passenger' : 'passengers'}`;
}

/**
 * The bookings the list can show: cancelled, rebooked and voided ones only when asked for. Their first
 * and last dates bound the dates that can be picked, and say where the latest booking is when a period
 * is empty.
 */
const listable = computed(() => bookings.value.filter((b) => (b.voided ? showVoided.value : b.closed ? showClosed.value : true)));
const earliestDate = computed(() => listable.value.reduce((min, b) => (!min || b.ds < min ? b.ds : min), ''));
const latestDate = computed(() => listable.value.reduce((max, b) => (b.ds > max ? b.ds : max), ''));

const isFiltered = computed(
  () =>
    filters.q.trim() !== '' ||
    periodKey.value !== 'all' ||
    filters.step !== '' ||
    filters.pkg !== '' ||
    unpaidOnly.value ||
    showVoided.value ||
    showClosed.value,
);

const sortLabel = computed(() => sortOptions.find((option) => option.key === filters.sort)?.label ?? 'Newest first');

function sortBy(field: string) {
  filters.sort = nextSort(filters.sort, field, firstDirection[field] ?? 'asc');
}

function clearFilters() {
  filters.q = '';
  filters.payment = '';
  filters.step = '';
  filters.pkg = '';
  periodKey.value = 'all';
  filters.closed = '';
  filters.voided = '';
}

// A named period can hold no bookings at all while the records stop earlier, as a quiet month does.
// The empty list then says so, and offers the latest month that has any.
const periodEmpty = computed(
  () =>
    range.value !== null &&
    latestDate.value !== '' &&
    !listable.value.some((b) => inRange(b.ds, range.value)),
);

const latestMonthTitle = computed(() => (latestDate.value ? monthTitle(monthKey(latestDate.value)) : ''));

function showLatestMonth() {
  const month = monthOf(latestDate.value);
  if (!month) return;
  const named = matchingPeriod(month, businessToday.value);
  if (named) {
    periodKey.value = named;
    return;
  }
  filters.period = 'custom';
  filters.from = month.from;
  filters.to = month.to;
}

function dateLabel(ds: string): string {
  // Inside a month heading the year is already on screen.
  return byDate.value ? formatDay(ds) : formatDate(ds);
}

function tripLabel(b: Booking): string {
  return b.destination ? `${b.package} · ${b.destination}` : b.package;
}

function badge(value: string): string {
  return 'status-' + value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function bookingLabel(b: Booking): string {
  return b.voided ? 'Voided' : stateLabel(b.bookingStatus);
}

function isTailored(b: Booking): boolean {
  return b.packageId == null;
}

// ----- Selecting several bookings -----

const selected = reactive(new Set<string>());
const selecting = ref(false);
const bulkBusy = ref<'' | 'paid' | 'confirm'>('');
let lastChecked: string | null = null;

/** The bookings on show, in the order shown: folded months hide theirs. */
const shownRows = computed(() => listedSections.value.flatMap((section) => (monthShown(section) ? section.items : [])));
const selectableShown = computed(() => shownRows.value.filter(isCounted));
const allShownSelected = computed(() => selectableShown.value.length > 0 && selectableShown.value.every((b) => selected.has(b.id)));
const someShownSelected = computed(() => selectableShown.value.some((b) => selected.has(b.id)));
const selectedBookings = computed(() => selectableShown.value.filter((b) => selected.has(b.id)));
const selectedUnpaid = computed(() => selectedBookings.value.filter((b) => b.paymentStatus !== 'Paid'));
// Only a reserved booking can be confirmed: each one moves a single step at a time.
const selectedReserved = computed(() => selectedBookings.value.filter((b) => b.bookingStatus === 'Reserved'));
const selectionDetail = computed(() => {
  const value = selectedBookings.value.reduce((sum, b) => sum + b.grossRevenue, 0);
  const single = selectedBookings.value.length === 1 ? `${selectedBookings.value[0].id} · ` : '';
  return `${single}${peso(value)} booked`;
});

function toggle(b: Booking) {
  if (!isCounted(b)) return;
  if (selected.has(b.id)) selected.delete(b.id);
  else selected.add(b.id);
  lastChecked = b.id;
}

/** Shift-click selects every booking between the last one ticked and this one. */
function onCheck(b: Booking, event: MouseEvent) {
  const order = shownRows.value;
  const from = lastChecked ? order.findIndex((item) => item.id === lastChecked) : -1;
  const to = order.findIndex((item) => item.id === b.id);
  if (event.shiftKey && from >= 0 && to >= 0) {
    const turnOn = !selected.has(b.id);
    for (const item of order.slice(Math.min(from, to), Math.max(from, to) + 1)) {
      if (!isCounted(item)) continue;
      if (turnOn) selected.add(item.id);
      else selected.delete(item.id);
    }
    lastChecked = b.id;
    return;
  }
  toggle(b);
}

function toggleAllShown() {
  lastChecked = null;
  if (allShownSelected.value) for (const b of selectableShown.value) selected.delete(b.id);
  else for (const b of selectableShown.value) selected.add(b.id);
}

function clearSelection() {
  selected.clear();
  lastChecked = null;
}

function toggleSelecting() {
  selecting.value = !selecting.value;
  if (!selecting.value) clearSelection();
}

// Folding, filtering and paging must also drop the Shift-click anchor if its row disappears.
watch(selectableShown, (list) => {
  if (!selected.size && !lastChecked) return;
  const still = new Set(list.map((b) => b.id));
  if (lastChecked && !still.has(lastChecked)) lastChecked = null;
  const before = selected.size;
  for (const id of selected) if (!still.has(id)) selected.delete(id);
  const removed = before - selected.size;
  if (removed && !bulkBusy.value) toast.info(`Removed ${countLabel(removed)} from the selection. Only visible bookings stay selected.`);
});

async function bulkUpdate(action: 'paid' | 'confirm') {
  if (bulkBusy.value) return;
  const targets = action === 'paid' ? selectedUnpaid.value : selectedReserved.value;
  if (targets.length === 0) return;
  bulkBusy.value = action;
  const before = targets.map((b) => ({ ...b }));
  const revisions = Object.fromEntries(targets.map((b) => [b.id, b.revision]));
  try {
    const result = await api.bulkBookings(targets.map((b) => b.id), action, revisions);
    await load(false);
    historyVersion.value += 1;
    clearSelection();
    selecting.value = false;
    const n = result.updated;
    const noun = n === 1 ? 'booking' : 'bookings';
    toast.success(action === 'paid' ? `${n} ${noun} marked as paid` : `${n} ${noun} confirmed`, canUndoStep(action) ? {
      action: undoAction(() => runUndo(
        'One of these bookings',
        () => restoreStates(before, result.bookings),
        `${n} ${noun} put back as they were`,
      )),
    } : undefined);
  } catch (e) {
    await load(false);
    toast.error(e instanceof ApiError && e.status === 409
      ? 'Some of these bookings changed or were voided while selected. The list is up to date now; check the selection and try again.'
      : 'Could not update the bookings. Check the connection, then try again.');
  } finally {
    bulkBusy.value = '';
  }
}

// ----- The booking panel -----

function openByCode(code: string) {
  const found = bookings.value.find((b) => b.id === code);
  if (found) openDetail(found);
}

function rememberBooking(b: Booking) {
  rememberRecent({ kind: 'booking', code: b.id, label: b.client, detail: `${b.id} · ${b.package} · ${peso(b.grossRevenue)}` });
}

function openDetail(b: Booking) {
  detailCode.value = b.id;
  detailVoidError.value = '';
  detailCloseError.value = '';
  detailActionError.value = '';
  detailOpen.value = true;
  rememberBooking(b);
}

async function editFromDetail(addTravelDate = false) {
  const b = detailBooking.value;
  if (!b) return;
  detailOpen.value = false;
  openEdit(b);
  returnToDetail.value = true;
  if (addTravelDate) {
    await nextTick();
    await focusField('travelDate');
  }
}

function bookingInput(b: Booking, revision: number): BookingInput {
  return {
    id: b.id,
    ds: b.ds,
    y: b.y,
    client: b.client,
    package: b.package,
    packageId: b.packageId,
    entryType: b.entryType,
    destination: b.destination,
    grossRevenue: b.grossRevenue,
    paymentStatus: b.paymentStatus,
    bookingStatus: b.bookingStatus,
    staffAssigned: b.staffAssigned,
    source: b.source,
    notes: b.notes,
    travelDate: b.travelDate ?? null,
    revision,
    // Putting back an amount that was already accepted is not a new question.
    confirmUnusual: true,
  };
}

/** Runs an undo; refused by the server when the booking has changed since, which is said plainly. */
async function runUndo(subject: string, steps: () => Promise<unknown>, done: string) {
  try {
    await steps();
    invalidateForecast();
    await load(false);
    historyVersion.value += 1;
    toast.success(done);
  } catch (e) {
    await load(false);
    const stale = e instanceof ApiError && e.status === 409 && (e.code === 'stale_revision' || e.code === 'write_conflict');
    toast.error(stale
      ? `${subject} changed after that, so the change could not be undone. Open it to change it by hand.`
      : e instanceof ApiError ? Object.values(e.fields)[0] ?? e.message : 'Could not undo the change. Check the connection, then change the booking by hand.');
  }
}

/** Puts each booking back as it was, in turn, against the revision the change left it at. */
async function restoreStates(before: Booking[], after: Booking[]) {
  for (const old of before) {
    const now = after.find((b) => b.id === old.id);
    if (now) await api.updateBooking(old.id, bookingInput(old, now.revision));
  }
}

/** Bookings only move forward for Staff, so only an Owner or Admin is offered the way back. */
function canUndoStep(action: BookingAction): boolean {
  return action === 'paid' || canManageRecords.value;
}

function advanceFromDetail() {
  const b = detailBooking.value;
  const step = b && !completeBlock(b, businessToday.value) ? nextStep(b) : null;
  if (step) void quickUpdate(step.action, step.done);
}

function savedMessage(b: Booking, done: string): string {
  const result = `Booking ${b.id} ${done} for ${b.client}.`;
  if (!isCounted(b)) return result;
  switch (completeBlock(b, businessToday.value)) {
    case 'no-date': return `${result} Add the travel date before completing.`;
    case 'not-yet': return `${result} Travel is on ${formatDate(b.travelDate!)}.`;
    case 'unpaid': return `${result} Check payment before completing.`;
  }
  const next = nextStep(b);
  return next ? `${result} Next, ${next.label.toLowerCase()}.` : result;
}

async function quickUpdate(action: BookingAction, done = 'marked as paid') {
  const b = detailBooking.value;
  if (!b || detailBusy.value) return;
  detailBusy.value = action === 'paid' ? 'paid' : 'advance';
  detailActionError.value = '';
  const before = { ...b };
  try {
    const result = await api.bulkBookings([b.id], action, { [b.id]: b.revision });
    await load(false);
    historyVersion.value += 1;
    const back = `Booking ${b.id} is ${stateLabel(action === 'paid' ? before.paymentStatus : before.bookingStatus).toLowerCase()} again`;
    toast.success(savedMessage(result.bookings[0], done), canUndoStep(action)
      ? { action: undoAction(() => runUndo(`Booking ${b.id}`, () => restoreStates([before], result.bookings), back)) }
      : undefined);
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      await load(false);
      detailActionError.value = 'This booking changed while it was open. The latest details are shown; try again if it still needs the update.';
    } else {
      detailActionError.value = e instanceof ApiError ? Object.values(e.fields)[0] ?? e.message : 'Could not update the booking.';
    }
  } finally {
    detailBusy.value = '';
  }
}

/** Runs one change from the booking panel, then shows the booking as it now stands. */
async function changeFromDetail(busy: BookingBusy, problem: { value: string }, change: (b: Booking) => Promise<void>) {
  const b = detailBooking.value;
  if (!b || detailBusy.value) return;
  detailBusy.value = busy;
  problem.value = '';
  try {
    await change({ ...b });
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) await load(false);
    problem.value = e instanceof ApiError ? conflictMessage(e, 'booking') : 'Could not save the change. Check the connection, then try again.';
  } finally {
    detailBusy.value = '';
  }
}

async function refreshAfterChange() {
  invalidateForecast();
  await load(false);
  historyVersion.value += 1;
}

function cancelFromDetail(reason: string) {
  return changeFromDetail('close', detailCloseError, async (b) => {
    const after = await api.cancelBooking(b.id, reason, b.revision);
    await refreshAfterChange();
    toast.success(`Booking ${b.id} cancelled`, canManageRecords.value
      ? { action: undoAction(() => runUndo(`Booking ${b.id}`, () => api.reopenBooking(b.id, after.revision), `Booking ${b.id} is open again`)) }
      : undefined);
  });
}

function rebookFromDetail(plan: { reason: string; travelDate: string; packageId: string | null }) {
  return changeFromDetail('close', detailCloseError, async (b) => {
    const newId = nextCode('BKG', bookings.value.map((x) => x.id), 2401);
    const { closed, created } = await api.rebookBooking(b.id, { ...plan, newId, revision: b.revision });
    await refreshAfterChange();
    openByCode(created.id);
    toast.success(savedMessage(created, `rebooked from ${b.id}`), canManageRecords.value
      ? {
          action: undoAction(() => runUndo('One of these bookings', async () => {
            await api.voidBooking(created.id, 'Rebooking undone straight after it was made', created.revision);
            await api.reopenBooking(closed.id, closed.revision);
          }, `Booking ${b.id} is open again`)),
        }
      : undefined);
  });
}

function reopenFromDetail() {
  return changeFromDetail('reopen', detailActionError, async (b) => {
    await api.reopenBooking(b.id, b.revision);
    await refreshAfterChange();
    toast.success(`Booking ${b.id} is open again`);
  });
}

function refundFromDetail() {
  return changeFromDetail('refund', detailActionError, async (b) => {
    const after = await api.refundBooking(b.id, 'Refunded', b.revision);
    await refreshAfterChange();
    toast.success(`Booking ${b.id} marked as refunded`, {
      action: undoAction(() => runUndo(
        `Booking ${b.id}`,
        () => api.refundBooking(b.id, b.paymentStatus, after.revision),
        `Booking ${b.id} is ${stateLabel(b.paymentStatus).toLowerCase()} again`,
      )),
    });
  });
}

async function voidFromDetail(reason: string) {
  const b = detailBooking.value;
  if (!b || detailBusy.value || !reason) return;
  detailBusy.value = 'void';
  detailVoidError.value = '';
  try {
    const after = await api.voidBooking(b.id, reason, b.revision);
    invalidateForecast();
    await load(false);
    historyVersion.value += 1;
    toast.success('Booking ' + b.id + ' voided', {
      action: undoAction(() => runUndo(`Booking ${b.id}`, () => api.restoreBooking(b.id, after.revision), `Booking ${b.id} restored`)),
    });
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) await load(false);
    detailVoidError.value = e instanceof ApiError ? conflictMessage(e, 'booking') : 'Could not void the booking.';
  } finally {
    detailBusy.value = '';
  }
}

async function restoreFromDetail() {
  const b = detailBooking.value;
  if (!b || detailBusy.value) return;
  detailBusy.value = 'restore';
  detailActionError.value = '';
  const reason = b.voidReason || 'Voided again after a restore';
  try {
    const after = await api.restoreBooking(b.id, b.revision);
    invalidateForecast();
    await load(false);
    historyVersion.value += 1;
    toast.success('Booking ' + b.id + ' restored', {
      action: undoAction(() => runUndo(`Booking ${b.id}`, () => api.voidBooking(b.id, reason, after.revision), `Booking ${b.id} voided again`)),
    });
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) await load(false);
    detailActionError.value = e instanceof ApiError ? conflictMessage(e, 'booking') : 'Could not restore the booking.';
  } finally {
    detailBusy.value = '';
  }
}

// ----- The booking form -----

const FIELD_LABELS = {
  client: 'Client or agency partner',
  packageId: 'Package',
  package: 'Trip or quotation name',
  destination: 'Destination',
  y: 'Passengers',
  grossRevenue: 'Total price',
  ds: 'Booking date',
  travelDate: 'Travel date',
  paymentStatus: 'Payment status',
  bookingStatus: 'Booking step',
  notes: 'Notes',
} as const;
type BookingField = keyof typeof FIELD_LABELS;

// Every field a save sends, for merging in someone else's changes after a conflict.
const MERGE_KEYS = [
  'ds', 'travelDate', 'y', 'client', 'package', 'packageId', 'entryType', 'destination', 'grossRevenue',
  'paymentStatus', 'bookingStatus', 'staffAssigned', 'source', 'notes', 'mode',
] as const;

// The checks the server makes on a price, made here first so the question comes before the save.
const UNUSUAL_MULTIPLE = 5;
const UNUSUAL_SAMPLE = 8;

// The booking as it was when the form opened, and as last read after a conflict.
const original = ref<Booking | null>(null);
const baseForm = ref<BookingForm | null>(null);
// Values someone else saved for fields this form had also changed, shown beside those fields.
const theirValues = ref<Partial<Record<BookingField, unknown>>>({});
const mergeNotice = ref('');
const openedSnapshot = ref('');
const completing = computed(() => editing.value && form.bookingStatus === 'Completed' && original.value?.bookingStatus !== 'Completed');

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
} = useFieldErrors<BookingField>('booking', FIELD_LABELS, {
  ds: () => (form.ds ? '' : 'Choose the date the booking was made.'),
  travelDate: () => {
    if (form.travelDate && form.travelDate < form.ds) return 'Choose a travel date on or after the booking date.';
    if (completing.value && !form.travelDate) return 'Add the travel date before completing this booking.';
    if (completing.value && form.travelDate && form.travelDate > businessToday.value) return 'Wait until the travel date to complete this booking.';
    return '';
  },
  paymentStatus: () => completing.value && form.paymentStatus !== 'Paid' ? 'Complete this booking once it is fully paid.' : '',
  y: () => {
    const y = form.y as unknown;
    if (typeof y !== 'number' || !Number.isInteger(y) || y < 1) return 'Enter the number of passengers, at least 1.';
    const limit = slotLimit.value;
    if (limit != null && y > limit) {
      return limit <= 0
        ? 'This package has no slots left. Choose another package or a tailored trip.'
        : `Only ${count(limit)} ${limit === 1 ? 'slot is' : 'slots are'} left on this package.`;
    }
    return '';
  },
  client: () => (form.client.trim() ? '' : 'Enter the client or agency partner.'),
  packageId: () => (form.mode === 'package' && !selectedPackage.value ? 'Choose a package, or switch to a tailored trip.' : ''),
  package: () => (form.mode === 'custom' && !form.package.trim() ? 'Name the trip or quotation.' : ''),
  destination: () => (form.mode === 'custom' && !form.destination.trim() ? 'Enter the destination.' : ''),
  grossRevenue: () =>
    Number.isFinite(form.grossRevenue) && form.grossRevenue >= 0 ? '' : 'Enter a price of zero or more.',
});

// A field already left is checked again as it changes, so its message goes once it is right.
watch(form, recheck);
// A different price is a different question.
watch(
  () => form.grossRevenue,
  () => {
    confirmUnusual.value = false;
    serverUnusual.value = '';
  },
);

watch(
  () => [form.client, form.ds, form.travelDate, form.package],
  () => {
    duplicateNote.value = '';
  },
);

const priceLocked = computed(() => editing.value && isPriceLocked(original.value?.bookingStatus, canManageRecords.value));
const statusOptions = computed(() => statusChoices(original.value?.bookingStatus ?? form.bookingStatus, canManageRecords.value));

const selectedPackage = computed(() =>
  form.mode === 'package' ? packages.value.find((p) => p.id === form.packageId) ?? null : null,
);

/** Seats this booking already holds on a package; an edit can keep them. */
function heldSeats(packageId: string | null): number {
  const b = original.value;
  return b && isCounted(b) && b.packageId === packageId ? b.y : 0;
}

/**
 * Seats the booking can take on the chosen package: what is free plus what it already holds.
 * A voided booking holds nothing and the server does not check its seats, so neither does this.
 */
const slotLimit = computed<number | null>(() => {
  const p = selectedPackage.value;
  if (!p || original.value?.voided) return null;
  return p.availableSlots + heldSeats(p.id);
});

const packageChoices = computed(() =>
  packages.value.map((p) => {
    const free = p.availableSlots + heldSeats(p.id);
    return {
      id: p.id,
      // A full package cannot be chosen, unless it is the one already on the booking.
      full: free <= 0 && p.id !== form.packageId,
      label: `${p.packageName} · ${free <= 0 ? 'full' : `${count(free)} ${free === 1 ? 'slot' : 'slots'} left`}`,
    };
  }),
);

const slotHint = computed(() => {
  const limit = slotLimit.value;
  if (limit == null || limit <= 0) return '';
  return limit === 1 ? '1 slot left on this package' : `${count(limit)} slots left on this package`;
});

const packageHint = computed(() => {
  const p = selectedPackage.value;
  if (!p) return packages.value.some((choice) => choice.availableSlots > 0)
    ? 'Choose a package to see open seats and fill in the price.'
    : 'No packages have open seats. You can still record a tailored trip.';
  return [p.destination, p.duration, `${peso(p.basePrice)} per passenger`].filter(Boolean).join(' · ');
});

const priceHint = computed(() => {
  const p = selectedPackage.value;
  if (!p || priceLocked.value) return '';
  const passengers = typeof form.y === 'number' && form.y > 0 ? form.y : 0;
  const listed = passengers * p.basePrice;
  if (form.grossRevenue === listed) {
    return `${count(passengers)} × ${peso(p.basePrice)}. Adjust for discounts or extras.`;
  }
  return `The package price would be ${peso(listed)}.`;
});

const dateNote = computed(() =>
  isAfter(form.ds, businessToday.value)
    ? 'This is after today. Bookings count on the day they were made, so check the date.'
    : '',
);

/** The middle booking amount, worked out the way the server does for its check. */
const usualAmount = computed<number | null>(() => {
  const others = bookings.value
    .filter((b) => b.id !== originalCode.value)
    .map((b) => b.grossRevenue)
    .sort((a, b) => a - b);
  if (others.length < UNUSUAL_SAMPLE) return null;
  const middle = Math.floor(others.length / 2);
  const median = others.length % 2 === 1 ? others[middle] : Math.trunc((others[middle - 1] + others[middle]) / 2);
  return median > 0 ? median : null;
});

const unusualAmount = computed(() => {
  const usual = usualAmount.value;
  if (usual == null) return false;
  if (original.value && original.value.grossRevenue === form.grossRevenue) return false;
  return form.grossRevenue >= usual * UNUSUAL_MULTIPLE;
});

const priceNote = computed(() => {
  if (serverUnusual.value) return serverUnusual.value;
  const usual = usualAmount.value;
  if (!unusualAmount.value || usual == null) return '';
  const said = `${peso(form.grossRevenue)} is more than ${UNUSUAL_MULTIPLE} times the usual booking (about ${peso(usual)}). Check for a stray digit`;
  return confirmUnusual.value ? `${said}, or save again to keep it.` : `${said}.`;
});

const saveLabel = computed(() => {
  if (saving.value) return 'Saving…';
  if (duplicateNote.value) return 'Save as a separate booking';
  if (confirmUnusual.value && (unusualAmount.value || serverUnusual.value)) return 'Save with this price';
  return editing.value ? 'Save changes' : 'Save booking';
});

// Names already used, offered as the field is typed, so one client is not spelled three ways.
const clientNames = computed(() => suggestions(bookings.value.map((b) => b.client)));
const destinationNames = computed(() =>
  suggestions([...packages.value.map((p) => p.destination), ...bookings.value.map((b) => b.destination)]),
);

function snapshotForm(): string {
  const { revision: _revision, ...rest } = form;
  return JSON.stringify(rest);
}

const formDirty = computed(() => showForm.value && snapshotForm() !== openedSnapshot.value);

// A new booking's unfinished form survives a reload or a closed tab.
const {
  restoredAt: draftRestoredAt,
  restore: restoreDraft,
  discard: discardDraft,
  startedLabel: draftStartedLabel,
} = useFormDraft<BookingForm>('booking', {
  active: () => showForm.value && !editing.value,
  dirty: () => formDirty.value,
  snapshot: () => ({ ...form }),
});

function blank(): BookingForm {
  return {
    id: '',
    ds: businessToday.value,
    y: 1,
    client: '',
    package: '',
    packageId: null,
    entryType: 'Package preset',
    destination: '',
    grossRevenue: 0,
    paymentStatus: 'Pending',
    bookingStatus: 'Pending',
    staffAssigned: 'Staff User',
    source: 'Package preset',
    notes: '',
    travelDate: '',
    revision: null,
    mode: 'package',
  };
}

function bookingToForm(b: Booking): BookingForm {
  return {
    id: b.id,
    ds: b.ds,
    y: b.y,
    client: b.client,
    package: b.package,
    packageId: b.packageId,
    entryType: b.entryType,
    destination: b.destination,
    grossRevenue: b.grossRevenue,
    paymentStatus: b.paymentStatus,
    bookingStatus: b.bookingStatus,
    staffAssigned: b.staffAssigned,
    source: b.source,
    notes: b.notes ?? '',
    travelDate: b.travelDate ?? '',
    revision: b.revision,
    mode: b.packageId == null ? 'custom' : 'package',
  };
}

function applyPackage() {
  if (form.mode !== 'package') return;
  const preset = packages.value.find((p) => p.id === form.packageId);
  if (!preset) return;
  form.package = preset.packageName;
  form.destination = preset.destination;
  form.grossRevenue = Number(form.y || 1) * preset.basePrice;
  form.entryType = 'Package preset';
  form.source = 'Package preset';
}

function onPackageChange() {
  applyPackage();
  touch('packageId');
  touch('y');
}

function setMode(next: BookingMode) {
  if (form.mode === next) return;
  form.mode = next;
  if (next === 'custom') {
    form.packageId = null;
    form.entryType = 'Custom quotation';
    form.source = 'Manual quotation';
  } else {
    form.entryType = 'Package preset';
    form.source = 'Package preset';
  }
}

function clearFormState() {
  formError.value = '';
  mergeNotice.value = '';
  theirValues.value = {};
  duplicateNote.value = '';
  confirmUnusual.value = false;
  serverUnusual.value = '';
  pendingRecovery.value = null;
  resetFieldErrors();
}

// A restored draft takes priority. Starting over can still use the package in the original link.
const linkedPackage = ref<PackageOption | null>(null);

function openForm() {
  if (!businessToday.value) {
    formError.value = businessDateError;
    toast.error(businessDateError);
    return;
  }
  linkedPackage.value = route.query.new === '1'
    ? packages.value.find((p) => p.id === route.query.package) ?? null
    : null;
  resetNewForm();
  editing.value = false;
  originalCode.value = '';
  original.value = null;
  baseForm.value = null;
  drawerTitle.value = 'New booking';
  clearFormState();
  returnToDetail.value = false;
  detailOpen.value = false;
  openedSnapshot.value = snapshotForm();
  // An unfinished booking from earlier comes back, under a new ID in case its ID was taken since.
  const kept = restoreDraft();
  if (kept) {
    Object.assign(form, kept, { id: form.id, revision: null, bookingStatus: 'Pending' });
    if (form.packageId && !selectedPackage.value) form.packageId = null;
  }
  showForm.value = true;
}

function resetNewForm() {
  Object.assign(form, blank());
  form.id = nextCode('BKG', bookings.value.map((b) => b.id), 2401);
  form.packageId = linkedPackage.value?.id ?? null;
  applyPackage();
}

/** Drops a restored draft and starts the form afresh. */
function startOver() {
  discardDraft();
  resetNewForm();
  resetFieldErrors();
  openedSnapshot.value = snapshotForm();
}

function closeForm() {
  // Closing a new booking's form on purpose lets its draft go.
  if (!editing.value) discardDraft();
  showForm.value = false;
  if (returnToDetail.value && detailBooking.value) detailOpen.value = true;
  returnToDetail.value = false;
}

function openEdit(b: Booking) {
  Object.assign(form, bookingToForm(b));
  original.value = b;
  baseForm.value = bookingToForm(b);
  editing.value = true;
  originalCode.value = b.id;
  drawerTitle.value = 'Edit booking';
  clearFormState();
  openedSnapshot.value = snapshotForm();
  showForm.value = true;
}

function describeValue(key: BookingField, value: unknown): string {
  switch (key) {
    case 'ds':
    case 'travelDate':
      return value ? formatDate(String(value)) : 'blank';
    case 'y':
      return count(Number(value));
    case 'grossRevenue':
      return peso(Number(value));
    case 'packageId':
      return packages.value.find((p) => p.id === value)?.packageName ?? (value ? String(value) : 'no package');
    case 'paymentStatus':
    case 'bookingStatus':
      return stateLabel(String(value ?? ''));
    default:
      return value ? `“${String(value)}”` : 'blank';
  }
}

function theirNote(key: BookingField): string {
  if (!(key in theirValues.value)) return '';
  return `Saved meanwhile as ${describeValue(key, theirValues.value[key])}.`;
}

function useTheirs(key: BookingField) {
  if (!(key in theirValues.value)) return;
  (form as Record<string, unknown>)[key] = theirValues.value[key];
  const rest = { ...theirValues.value };
  delete rest[key];
  theirValues.value = rest;
}

function describeMerge(changed: readonly (keyof BookingForm)[], conflicts: readonly (keyof BookingForm)[], voided: boolean): string {
  const named = (keys: readonly (keyof BookingForm)[]) =>
    keys.filter((key): key is BookingField => key in FIELD_LABELS).map((key) => FIELD_LABELS[key]);
  const taken = named(changed.filter((key) => !conflicts.includes(key)));
  const both = named(conflicts);
  const parts = ['Someone saved this booking while it was open here.'];
  if (voided) parts.push('It has also been voided.');
  if (taken.length) parts.push(`Their ${taken.length === 1 ? 'change' : 'changes'} to ${listNames(taken)} ${taken.length === 1 ? 'is' : 'are'} now in this form.`);
  if (both.length) parts.push(`You both changed ${listNames(both)}: your value is kept, with theirs shown beside it.`);
  parts.push('Your other changes are kept; save again when it looks right.');
  return parts.join(' ');
}

/**
 * After a conflict, the latest saved booking is merged into the form rather than replacing it:
 * nothing typed here is lost, and the next save goes through against the latest version.
 */
function applyMerge(): boolean {
  const saved = bookings.value.find((b) => b.id === originalCode.value);
  if (!saved || !baseForm.value) return false;
  const theirs = bookingToForm(saved);
  const mine: BookingForm = { ...form };
  const { merged, changedByOthers, conflicts } = mergeDraft(baseForm.value, mine, theirs, MERGE_KEYS);
  Object.assign(form, merged, { revision: saved.revision });
  const shown = conflicts.filter((key): key is BookingField & keyof BookingForm => key in FIELD_LABELS);
  theirValues.value = Object.fromEntries(shown.map((key) => [key, theirs[key]]));
  mergeNotice.value = describeMerge(changedByOthers, conflicts, !!saved.voided && !original.value?.voided);
  baseForm.value = theirs;
  original.value = saved;
  formError.value = '';
  recheck();
  return true;
}

async function load(showErrorToast = true): Promise<boolean> {
  try {
    const config = await api.appConfig();
    businessToday.value = config.today;
    const payload = await api.bookings();
    bookings.value = payload.bookings;
    packages.value = payload.packages;
    return true;
  } catch {
    if (showErrorToast) {
      if (!businessToday.value) toast.error(businessDateError);
      toast.error('We could not load the bookings. Please refresh and try again.');
    }
    return false;
  } finally {
    loading.value = false;
  }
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
    importPreviewData.value = await api.importBookingsPreview(file);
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
  const known = new Set(bookings.value.map((b) => b.id));
  try {
    const result = await api.importBookingsCommit(file);
    invalidateForecast();
    await load();
    showImport.value = false;
    // What the import added, so it can be taken back as one step.
    const added = bookings.value.filter((b) => !known.has(b.id));
    const noun = result.imported === 1 ? 'booking' : 'bookings';
    toast.success(`${result.imported} ${noun} imported`, added.length && canManageRecords.value
      ? { action: undoAction(() => undoImport(added.map((b) => b.id))) }
      : undefined);
  } catch (e) {
    importError.value = e instanceof ApiError ? Object.values(e.fields)[0] ?? e.message : 'Could not import the file.';
  } finally {
    importBusy.value = false;
  }
}

/**
 * Takes an import back by voiding what it added. Imported bookings hold no seats, so nothing
 * else moves; they stay in the history, out of every total, like any voided booking.
 */
async function undoImport(codes: string[]) {
  let undone = 0;
  const failed: string[] = [];
  for (const code of codes) {
    const now = bookings.value.find((b) => b.id === code);
    if (!now || now.voided) continue;
    try {
      await api.voidBooking(code, 'Import undone straight after it was made', now.revision);
      undone += 1;
    } catch {
      failed.push(code);
    }
  }
  invalidateForecast();
  await load(false);
  historyVersion.value += 1;
  if (undone > 0) {
    toast.success(`Import undone: ${undone} ${undone === 1 ? 'booking' : 'bookings'} voided, kept in the history and out of every total`);
  }
  if (failed.length > 0) {
    toast.error(`${failed.length} imported ${failed.length === 1 ? 'booking' : 'bookings'} could not be voided (${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}). Void them from the list.`);
  }
}

function conflictMessage(error: ApiError, noun: string): string {
  if (error.status !== 409) return Object.values(error.fields)[0] ?? error.message;
  if (error.code === 'duplicate_code') return error.message;
  if (error.code === 'stale_revision' || error.code === 'write_conflict') {
    return `This ${noun} changed while you were working. Review the refreshed record before saving again.`;
  }
  return Object.values(error.fields)[0] ?? error.message;
}

function sameBooking(saved: Booking, submitted: BookingInput): boolean {
  return saved.id === submitted.id
    && saved.ds === submitted.ds
    && saved.y === submitted.y
    && saved.client === submitted.client
    && saved.package === submitted.package
    && saved.packageId === submitted.packageId
    && saved.entryType === submitted.entryType
    && saved.destination === submitted.destination
    && saved.grossRevenue === submitted.grossRevenue
    && saved.paymentStatus === submitted.paymentStatus
    && saved.bookingStatus === submitted.bookingStatus
    && (saved.staffAssigned ?? '') === (submitted.staffAssigned ?? '')
    && saved.source === submitted.source
    && (saved.notes ?? '') === (submitted.notes ?? '')
    && (saved.travelDate ?? '') === (submitted.travelDate ?? '');
}

function announceCreated(saved: Booking) {
  discardDraft();
  rememberBooking(saved);
  if (byDate.value) monthChoices.set(monthKey(saved.ds), true);
  toast.success(savedMessage(saved, 'added'), {
    action: { label: 'Open', run: () => openDetail(saved) },
  });
}

function applyCreatedBookingRecovery(payload: BookingInput): boolean {
  const saved = bookings.value.find((b) => b.id === payload.id);
  if (!saved) return false;

  confirmUnusual.value = false;
  serverUnusual.value = '';
  if (sameBooking(saved, payload)) {
    showForm.value = false;
    announceCreated(saved);
    return true;
  }

  Object.assign(form, bookingToForm(saved));
  original.value = saved;
  baseForm.value = bookingToForm(saved);
  editing.value = true;
  originalCode.value = saved.id;
  drawerTitle.value = 'Edit booking';
  openedSnapshot.value = snapshotForm();
  formError.value = 'A booking with this ID is already saved with different details. Review the saved booking before changing it.';
  return true;
}

async function recoverCreatedBooking(payload: BookingInput): Promise<boolean> {
  if (!await load(false)) {
    pendingRecovery.value = { kind: 'create', payload };
    formError.value = createRecoveryError;
    return true;
  }
  return applyCreatedBookingRecovery(payload);
}

async function mergeAfterConflict(): Promise<boolean> {
  if (!await load(false)) {
    pendingRecovery.value = { kind: 'stale-edit' };
    formError.value = staleRecoveryError;
    return true;
  }
  if (applyMerge()) return true;
  formError.value = 'This booking was not found after reloading. Refresh the page before making another change.';
  return true;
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
    if (applyCreatedBookingRecovery(pending.payload)) return true;
    formError.value = 'The booking was not found after reloading. Review the draft, then save again if it still needs to be created.';
    return true;
  }

  if (applyMerge()) return true;
  formError.value = 'The booking was not found after reloading. Refresh the page before making another change.';
  return true;
}

/** Where the server's field names land on this form; the trip fields follow the booking type. */
function serverFieldMap(): Record<string, BookingField> {
  const tripFields: Record<string, BookingField> = form.mode === 'package'
    ? { package: 'packageId', destination: 'packageId' }
    : { package: 'package', destination: 'destination' };
  return { ds: 'ds', travelDate: 'travelDate', bookingStatus: 'bookingStatus', paymentStatus: 'paymentStatus', y: 'y', client: 'client', grossRevenue: 'grossRevenue', packageId: 'packageId', ...tripFields };
}

function toPayload(): BookingInput {
  return {
    id: form.id,
    ds: form.ds,
    y: form.y,
    client: form.client,
    package: form.package,
    packageId: form.packageId,
    entryType: form.entryType,
    destination: form.destination,
    grossRevenue: form.grossRevenue,
    paymentStatus: form.paymentStatus,
    // A new booking always starts at the first step, whatever an older draft held.
    bookingStatus: editing.value ? form.bookingStatus : 'Pending',
    staffAssigned: form.staffAssigned,
    source: form.source,
    notes: form.notes,
    travelDate: form.travelDate || null,
    revision: form.revision,
    confirmUnusual: confirmUnusual.value,
    confirmDuplicate: duplicateNote.value !== '',
  };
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
  // Far above the usual price: ask once, beside the price, before anything is sent.
  if (unusualAmount.value && !confirmUnusual.value) {
    confirmUnusual.value = true;
    void focusField('grossRevenue');
    return;
  }

  saving.value = true;
  const payload = toPayload();
  const before = editing.value && original.value ? { ...original.value } : null;
  try {
    const saved = editing.value
      ? await api.updateBooking(originalCode.value, payload)
      : await api.createBooking(payload);
    invalidateForecast();
    await load();
    pendingRecovery.value = null;
    confirmUnusual.value = false;
    serverUnusual.value = '';
    historyVersion.value += 1;
    if (before) {
      toast.success(savedMessage(saved, 'saved'), before.bookingStatus === saved.bookingStatus || canManageRecords.value ? {
        action: undoAction(() => runUndo(`Booking ${saved.id}`, () => api.updateBooking(saved.id, bookingInput(before, saved.revision)), `Booking ${saved.id} is back as it was`)),
      } : undefined);
    } else {
      announceCreated(saved);
    }
    // An edit goes back to the booking it came from, now showing the change.
    if (editing.value) detailCode.value = payload.id;
    showForm.value = false;
    if (returnToDetail.value) detailOpen.value = true;
    returnToDetail.value = false;
  } catch (e) {
    if (e instanceof ApiError && e.status === 409 && e.code === 'unusual_revenue') {
      serverUnusual.value = e.message;
      confirmUnusual.value = true;
      void focusField('grossRevenue');
      return;
    }
    if (e instanceof ApiError && e.code === 'possible_duplicate') {
      duplicateNote.value = e.message;
      void focusField('client');
      return;
    }
    if (!editing.value && (!(e instanceof ApiError) || e.status >= 500 || e.status === 409)) {
      if (await recoverCreatedBooking(payload)) return;
    }
    if (e instanceof ApiError && e.status === 409) {
      if (editing.value && (e.code === 'stale_revision' || e.code === 'write_conflict') && await mergeAfterConflict()) return;
      await load();
    }
    if (e instanceof ApiError) {
      // A problem with one field goes beside that field; anything else is said at the top.
      const unplaced = placeServerErrors(e.fields, serverFieldMap());
      if (problems.value.length > 0) void focusField(problems.value[0].key);
      formError.value = unplaced[0] ?? (problems.value.length > 0 ? '' : conflictMessage(e, 'booking'));
    } else {
      formError.value = 'Could not reach the server, so nothing was saved. Your entries are still here; check the connection and save again.';
    }
  } finally {
    saving.value = false;
  }
}

const loadError = ref(false);

/** The first load failed: say so, rather than showing an empty list as if there were no records. */
async function retryLoad() {
  loadError.value = false;
  loading.value = true;
  if (!(await load())) loadError.value = true;
}

/** A link such as /bookings?open=BKG-2401 (from search or another page) opens that booking. */
function openFromAddress() {
  const code = typeof route.query.open === 'string' ? route.query.open : '';
  if (!code) return;
  const found = bookings.value.find((b) => b.id.toLowerCase() === code.toLowerCase());
  if (found) openDetail(found);
  void router.replace({ query: { ...route.query, open: undefined } });
}

onMounted(async () => {
  if (!(await load())) {
    loadError.value = true;
    return;
  }
  openFromAddress();
  // "Record a booking" arrives with ?new=1, and a package's "Book this package" adds ?package=.
  if (route.query.new === '1') {
    openForm();
    void router.replace({ query: { ...route.query, new: undefined, package: undefined } });
  }
});

watch(() => route.query.open, (value) => {
  if (value && !loading.value) openFromAddress();
});
</script>

<style scoped>
.initial-step {
  align-self: start;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.initial-step strong {
  display: block;
  margin-bottom: 4px;
  color: var(--color-text-primary);
}

.payment-note {
  flex-wrap: wrap;
  gap: 0 0.6em;
  line-height: 1.4;
}

.booking-states {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 14px;
  margin-block: 2px;
}

.booking-states .record-badge:first-child {
  color: var(--color-text-primary);
  font-weight: 600;
}

.month-bar .month-bar-name {
  white-space: normal;
}

@container ledger-summary (max-width: 359px) {
  .ledger-stat-action .ledger-chip .ui-icon {
    display: none;
  }

  .ledger-stat {
    padding-inline: 10px;
  }

  .ledger-stat-parts {
    flex-flow: row wrap;
    gap: 0 8px;
  }
}

.booking-mode {
  border: none;
  padding: 0;
  margin: 0 0 var(--space-5);
  min-width: 0;
}

.booking-mode legend {
  padding: 0;
  margin-bottom: 8px;
}

.booking-mode-options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  background: var(--color-surface-sunken);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

.booking-mode-option {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.booking-mode-option:hover {
  color: var(--color-text-primary);
}

.booking-mode-option input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  margin: 0;
}

.booking-mode-option.selected {
  background: var(--color-surface);
  color: var(--color-primary);
  box-shadow: var(--shadow-md);
}

.booking-mode-option:focus-within {
  outline: 2px solid var(--color-ring);
  outline-offset: 1px;
}

/* The columns keep their widths whatever is on show, so opening or folding a month, sorting, or
   changing the period or filters never shifts them. Each fixed width fits the widest thing its column
   holds: a date (a list not in months puts the year under it), three digits under "Pax", a month's
   revenue in the millions, "Partially paid" or "12 unpaid", "Confirmed". Client and Trip share the
   rest, and never get narrower than their longest single word ("Southbound") or than a folded month's
   line, so a name breaks between words, not inside one: on a narrower screen the table scrolls
   sideways first. */
.bookings-table {
  table-layout: fixed;
  min-width: 740px;
}

.col-select {
  width: 40px;
}

.col-date {
  width: 76px;
}

.col-pax {
  width: 66px;
}

.col-revenue {
  width: 112px;
}

.col-payment {
  width: 116px;
}

.col-status {
  width: 104px;
}

.bookings-table .row-open {
  overflow-wrap: break-word;
}

/* A booking number stays whole: "BKG-2590", never "BKG-" over "2590". */
.row-id {
  white-space: nowrap;
}

.trip-name {
  display: block;
  overflow-wrap: break-word;
  color: var(--color-text-primary);
}

.kind-tag {
  display: inline-block;
  margin-left: 6px;
  padding: 0 7px;
  border-radius: var(--radius-pill);
  background: var(--tone-primary-surface);
  color: var(--tone-primary-ink);
  font-size: var(--text-xs);
  font-weight: 600;
}
</style>
