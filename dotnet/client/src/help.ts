/**
 * Help, organised by task. Each topic names the pages it belongs to, so help opens on what is in
 * front of the person, and the page someone must be able to open to need it, so Staff are not
 * shown the forecast or Team & access.
 */

export type HelpBlock =
  | { kind: 'text'; text: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'list'; items: string[] }
  | { kind: 'terms'; items: [string, string][] }
  | { kind: 'keys'; items: [string[], string][] };

export interface HelpTopic {
  id: string;
  title: string;
  summary: string;
  pages: string[];
  /** The page this needs access to; topics for pages a role cannot open are left out. */
  access?: string;
  keywords: string;
  blocks: HelpBlock[];
  related?: string[];
}

export const helpTopics: HelpTopic[] = [
  {
    id: 'record-booking',
    title: 'Record a booking',
    summary: 'Add a booking for a package or a tailored trip.',
    pages: ['/bookings', '/home', '/packages'],
    access: '/bookings',
    keywords: 'new booking add client passengers price package tailored custom quotation seats slots unusual amount',
    blocks: [
      {
        kind: 'steps',
        items: [
          'On Bookings, choose Add booking (or press N).',
          'Pick Ready-made package or Tailored (custom) trip, then enter the client’s name.',
          'For a ready-made trip, select a package with enough open seats. If you started from Packages or reopened a draft, check the package already shown.',
          'Enter the passenger count. The package price fills in once you choose a package. Check the total and adjust it for discounts or extras. For a tailored trip, enter your own quote.',
          'Check the booking date, add the travel date if known and set the payment status. Choose Save booking. The booking starts as Pending and holds seats on the selected package.',
        ],
      },
      {
        kind: 'text',
        text: 'The booking date is the day the booking was made. The forecast counts bookings by this date, so it should not be the travel date, which has its own box.',
      },
      {
        kind: 'text',
        text: 'A price far above the usual booking is queried beside the price before it is saved, and so is a booking that looks already recorded. One mistyped figure would read as a seasonal spike in the forecast for a year.',
      },
    ],
    related: ['payments', 'change-plans', 'packages'],
  },
  {
    id: 'payments',
    title: 'Move a booking along and mark it paid',
    summary: 'Update one booking from its panel, or several at once.',
    pages: ['/bookings', '/home'],
    access: '/bookings',
    keywords: 'paid payment confirm confirmed status bulk several select many undo partially paid booked value unpaid follow-up stage balance receipts fold month',
    blocks: [
      {
        kind: 'steps',
        items: [
          'Check the booking stage beside the client’s name and read Payment separately. A Reserved booking holds seats even when payment is pending.',
          'Open the booking and choose Mark as reserved, then Confirm booking when the trip is confirmed. Confirmation moves the seats from on hold to sold.',
          'Choose Mark as paid once you have received full payment. Mark as completed becomes available when the travel date has arrived and the booking is fully paid.',
          'For a batch, tick the bookings or Shift-click to select a range. On a phone, choose Select bookings from the three-dot menu first. Folding a month removes its bookings from the selection.',
          'Check the counts at the bottom before marking bookings paid or confirming them. Only visible selections count. Confirm applies only to Reserved bookings.',
          'When Undo appears, choose it or press Ctrl+Z (⌘Z on a Mac) while the notice shows. Only an Admin or the Owner can move a booking back a step.',
        ],
      },
      {
        kind: 'text',
        text: 'Under Payment follow-up, choose Show unpaid to find pending and partially paid bookings. The booked value is their full price. ProphetOps records payment status only, so check receipts for the outstanding balance.',
      },
    ],
    related: ['change-plans', 'shortcuts'],
  },
  {
    id: 'change-plans',
    title: 'Cancel or rebook a booking',
    summary: 'For when plans change: a client cancels, a typhoon hits, or the trip moves.',
    pages: ['/bookings'],
    access: '/bookings',
    keywords: 'cancel cancelled rebook rebooked reschedule move date typhoon weather refund refunded reopen travel',
    blocks: [
      {
        kind: 'steps',
        items: [
          'Open the booking and choose Rebook or cancel beside the quick updates. Choose Rebook or Cancel booking and give a reason.',
          'For a rebooking, pick the new travel date and check the package and price. Choose Rebook at the bottom to create a linked replacement. Keep as is leaves the original booking unchanged.',
          'To see cancelled and rebooked bookings, choose the three dots above the list, then Show cancelled and rebooked.',
        ],
      },
      {
        kind: 'text',
        text: 'Cancelled and rebooked bookings stay on record, give their seats back, and are left out of every total and the forecast. A completed trip can no longer be cancelled or rebooked.',
      },
      {
        kind: 'text',
        text: 'An Admin or the Owner can mark a cancelled booking as refunded, or reopen one that was closed by mistake.',
      },
    ],
    related: ['payments', 'record-booking'],
  },
  {
    id: 'void-restore',
    title: 'Void or restore a record',
    summary: 'Take a record made by mistake out of the totals without losing it.',
    pages: ['/bookings', '/expenses'],
    // Owner and Admin only, like Expenses.
    access: '/expenses',
    keywords: 'void delete remove duplicate mistake restore undo voided history',
    blocks: [
      {
        kind: 'text',
        text: 'Records are voided rather than deleted. A voided record keeps its history but is left out of every total, Reports and the forecast. A voided booking gives its seats back to the package.',
      },
      {
        kind: 'steps',
        items: [
          'Open the record, choose Void, and say why (for example, entered twice).',
          'To see voided records, choose the three dots above the list, then Show voided bookings or Show voided expenses.',
          'Open a voided record and choose Restore to count it again. A booking can only be restored while its package has the seats.',
        ],
      },
    ],
    related: ['payments'],
  },
  {
    id: 'packages',
    title: 'Keep packages and seats up to date',
    summary: 'What open, sold and on-hold slots mean, and how bookings change them.',
    pages: ['/packages'],
    access: '/packages',
    keywords: 'package slots seats open sold on hold held reserved unconfirmed low critical status threshold alert photo price catalog capacity',
    blocks: [
      {
        kind: 'terms',
        items: [
          ['Open slots', 'Seats still for sale. A booking takes its passengers from here.'],
          ['Sold slots', 'Seats of confirmed bookings, kept up to date as bookings are confirmed, edited, cancelled or voided.'],
          ['On hold', 'Seats of bookings not confirmed yet (Pending or Reserved). Confirming the booking makes them sold; cancelling or voiding it puts them back on sale. The bookings keep this number, so it is not typed in.'],
          ['Stock today', 'Critical, Low and Normal describe the number of open slots right now. Select a level to filter the package list. An Admin or the Owner can change the thresholds under Set slot levels in the three-dot menu.'],
        ],
      },
      {
        kind: 'text',
        text: 'Open a package to see its seats, photo and history, to book it straight away, or to see its bookings.',
      },
    ],
    related: ['record-booking', 'package-demand', 'forecast-decisions'],
  },
  {
    id: 'expenses',
    title: 'Record and settle expenses',
    summary: 'Add costs, keep track of what is still owed, and mark it paid.',
    pages: ['/expenses'],
    access: '/expenses',
    keywords: 'expense cost spending add pending owed paid category related package supplier receipt',
    blocks: [
      {
        kind: 'steps',
        items: [
          'Choose Add expense (or press N), then the date, category and amount.',
          'Name the related package to keep its costs together in Reports.',
          'Choose Pending for costs still owed. Once settled, open the expense and mark it paid.',
          'To settle several expenses, tick their boxes and check the count before marking them paid. On a phone, choose Select expenses from the three-dot menu first. Folding a month removes its expenses from the selection.',
        ],
      },
      {
        kind: 'text',
        text: 'For a spending comparison, choose Adjust estimate or Show comparisons above the list. Under Compare recorded expenses, choose a month to see the previous year’s records. This clears any search, category or pending filter.',
      },
    ],
    related: ['forecast-decisions', 'cost-scenario', 'export'],
  },
  {
    id: 'read-forecast',
    title: 'Read the forecast',
    summary: 'What the line, the shaded range and the average error mean.',
    pages: ['/home', '/bookings', '/packages', '/expenses'],
    access: '/home',
    keywords: 'forecast holt-winters holt winters model prediction range likely 80% average miss mape season trend 24 months chart line seasonal accuracy revenue peak arrows history payment follow-up slots',
    blocks: [
      {
        kind: 'text',
        text: 'Start with the forecast dates on Home. The total covers all six months of booking revenue. The peak shows the month with the highest expected revenue and its amount. The 80% range applies to that month alone. Payment follow-up opens bookings with pending or partial payments. Packages low on slots opens the list of low and critical packages. All clear means neither list needs attention.',
      },
      {
        kind: 'terms',
        items: [
          ['Solid navy line', 'Gross revenue by booking date. Voided, cancelled and replaced bookings are excluded.'],
          ['Dashed teal line', 'Holt-Winters projects the usual level, trend and yearly seasonal pattern into the next six months.'],
          ['Shaded range', 'The 80% prediction range aims to cover about 8 in 10 outcomes. View test shows how often it did so on past records.'],
          ['Average error', 'Below the chart, compare the model’s error on unseen months with the error from repeating the same month last year. A smaller error means a closer estimate on those records.'],
        ],
      },
      {
        kind: 'list',
        items: [
          'Choose a month below the chart or tap a point on the dashed line. The estimate and 80% range update together. The percentage compares that month with the preceding forecast month when available. The arrows also reach earlier recorded months. Press Escape to return to the peak.',
          'The forecast needs at least 24 months of records to tell the seasonal pattern from the trend.',
          'If recent months have no bookings, the forecast works from the last month that has them, and says so. Record those months to bring it up to date.',
          'Bookings compares the current month with expected booking counts and revenue. Packages shows passenger demand. Both count by booking date for the whole agency.',
          'It is worked out again whenever bookings change. The running month joins in once it is over.',
          'It does not forecast expenses, cash, profit, or individual packages. The cost scenario and each package’s expected demand are built on it with a stated assumption.',
        ],
      },
    ],
    related: ['forecast-accuracy', 'forecast-in-words', 'forecast-decisions', 'glossary'],
  },
  {
    id: 'forecast-accuracy',
    title: 'Check how accurate the forecast has been',
    summary: 'The forecast rerun from past months and compared with what was recorded.',
    pages: ['/home'],
    access: '/home',
    keywords: 'accuracy accurate test tested backtest rolling past months unseen error miss mape baseline same month last year range hit how good reliable trust csv download research',
    blocks: [
      {
        kind: 'steps',
        items: [
          'On Home, compare the two average errors below the chart. Choose View test for the breakdown.',
          'Under Accuracy on months it had not seen, compare the two methods at each forecast horizon. You can also find the table in Monthly figures and model details.',
          'Choose Download the test as CSV for every forecast it compared, one row each.',
        ],
      },
      {
        kind: 'text',
        text: 'The test stands at each past month in turn, makes the forecast again using only the months before it, and compares each forecast with what was recorded afterwards. Nothing it is checked against was used to make it.',
      },
      {
        kind: 'terms',
        items: [
          ['Holt-Winters miss', 'The average absolute difference from the recorded figure. Percentage errors exclude months with zero revenue. If percentages are unavailable, the summary compares misses in pesos.'],
          ['Same month last year', 'The miss of the simplest seasonal guess: repeating what was recorded a year earlier. A useful forecast should miss less.'],
          ['Inside the range', 'How often the recorded figure fell inside the 80% range. About 8 in 10 is what the range aims for.'],
        ],
      },
      {
        kind: 'text',
        text: 'The test needs 25 recorded months: two years to learn from and at least one more to check. It shows how the method did on the months recorded in ProphetOps, not a promise about the months ahead.',
      },
    ],
    related: ['read-forecast', 'forecast-in-words'],
  },
  {
    id: 'forecast-in-words',
    title: 'Read the forecast in plain words',
    summary: 'A short explanation of the forecast, worded by ProphetOps or, where the agency sets it up, by Gemini.',
    pages: ['/home'],
    access: '/home',
    keywords: 'plain words explain explanation summary ai artificial intelligence gemini google wording simple language',
    blocks: [
      {
        kind: 'steps',
        items: [
          'On Home, open Monthly figures and model details.',
          'Read In plain words at the top: where the forecast is heading, its highest month, the range and how the accuracy test went.',
          'Where the agency has set up Gemini, choose Word it with Gemini for its wording of the same figures.',
        ],
      },
      {
        kind: 'text',
        text: 'Holt-Winters makes every figure; Gemini only rewords them. It is given the agency’s monthly totals, the forecast and its accuracy test, never a client, a booking or a member of staff, and its wording is shown only if every figure in it is one of the forecast’s own. Otherwise ProphetOps’ wording stays, with the reason.',
      },
      {
        kind: 'text',
        text: 'Gemini’s models are tried strongest first: when one is busy, at its limit or fails, the next is asked, and ProphetOps’ wording is the last resort. The wording names the model that wrote it.',
      },
      {
        kind: 'text',
        text: 'Gemini stays off unless a Gemini API key is set on the server. Its answers are kept for a while, and it is asked at most a set number of times an hour.',
      },
    ],
    related: ['read-forecast', 'forecast-accuracy'],
  },
  {
    id: 'forecast-decisions',
    title: 'Act on the forecast’s suggestions',
    summary: 'Check the forecast against last year’s spending and the bookings already in hand.',
    pages: ['/home', '/expenses', '/packages', '/bookings'],
    access: '/home',
    keywords: 'decision decisions suggestion recommendation review evidence peak uncertainty decrease spending plan',
    blocks: [
      {
        kind: 'steps',
        items: [
          'On Home, find Decisions to review below the chart. The link beside it opens recorded spending for the peak month one year earlier.',
          'Under Decisions to review, select a suggestion to highlight the relevant months on the chart. Several suggestions about one month share a single spending comparison.',
          'On Expenses, choose Adjust estimate or Show comparisons to find the same months under Compare recorded expenses.',
          'Review current bookings, supplier quotes and upcoming events before committing to new spending.',
        ],
      },
      {
        kind: 'text',
        text: 'For capacity decisions, use Agency demand and May run short on Packages. Open a package to compare its expected passengers with the slots available today.',
      },
    ],
    related: ['read-forecast', 'cost-scenario', 'package-demand'],
  },
  {
    id: 'cost-scenario',
    title: 'See what the coming months could leave after costs',
    summary: 'The revenue forecast less an assumed level of spending, with the assumption in plain view.',
    pages: ['/expenses'],
    access: '/home',
    keywords: 'scenario what if plan planning budget costs spending share revenue after costs margin last year same month coming months loss',
    blocks: [
      {
        kind: 'steps',
        items: [
          'On Expenses, choose Adjust estimate beside Estimated revenue after costs above the list.',
          'Use a share of forecast revenue or repeat spending from the same month a year earlier.',
          'For a share, type the percentage to try. The button beside it puts back the share spending took over the last 12 recorded months.',
        ],
      },
      {
        kind: 'text',
        text: 'The estimate subtracts your assumed spending from forecast booking revenue each month. The range uses the low and high revenue forecasts. If spending exceeds 100% of revenue, higher revenue means a larger loss. The estimate cannot tell you how much cash is available.',
      },
      {
        kind: 'list',
        items: [
          'A share of revenue moves spending up and down with revenue; the same month last year keeps it as it was then.',
          'Months the forecast covers that have already passed are left out: record their bookings instead.',
          'Nothing here is saved or changes an expense.',
        ],
      },
    ],
    related: ['read-forecast', 'expenses'],
  },
  {
    id: 'package-demand',
    title: 'See which packages may run short of slots',
    summary: 'Each package’s share of the passenger forecast against its open slots, and a price to consider.',
    pages: ['/packages'],
    access: '/home',
    keywords: 'demand short run out sold out capacity slots seats share passengers forecast price raise offer discount suggestion outlook',
    blocks: [
      {
        kind: 'steps',
        items: [
          'On Packages, read the dates under Agency demand. This outlook covers the whole agency. Under May run short, choose Show it or Show them to filter the list.',
          'Open a package. Stock today describes the current number of open slots. Under the seat bar, compare Expected demand for the dates shown (up to three months) with those slots. A package can have Normal stock today and still run short.',
          'Where a price is suggested, choose Use this price to fill it into the package form. Review it and save, or close the form to keep the price as it is.',
        ],
      },
      {
        kind: 'terms',
        items: [
          ['Share', 'The package’s part of all passengers booked over the last 12 recorded months. Tailored trips count in the total but belong to no package.'],
          ['Likely to run short', 'Even the low end of the expected passengers is more than the open slots.'],
          ['Could run short', 'The high end is more than the open slots; the low end is not.'],
          ['Price to consider', 'About 5% more for a package likely to run short, or a limited offer of about 5% off when at least 10 slots are open and even the high end would fill at most half of them. Rounded to ₱100, never more than 10% either way.'],
        ],
      },
      {
        kind: 'text',
        text: 'This is an estimate. Packages have no travel dates, so it sets passengers by booking month against today’s open slots and assumes each package keeps its recent share. Nothing changes until someone saves the package, and bookings already made keep their prices.',
      },
    ],
    related: ['packages', 'read-forecast'],
  },
  {
    id: 'reports',
    title: 'Review a period in Reports',
    summary: 'Totals for any period, compared like for like with the one before.',
    pages: ['/reports'],
    access: '/reports',
    keywords: 'report reports period month year compare comparison previous revenue costs after costs profit print export csv breakdown',
    blocks: [
      {
        kind: 'steps',
        items: [
          'Choose a period. It is kept in the address, so the page can be bookmarked or shared.',
          'Check which months had higher costs than revenue and which package contributed the most. The summary table compares the same stretch of each period.',
          'Print it, or Export CSV for the monthly figures and a total.',
        ],
      },
      {
        kind: 'terms',
        items: [
          ['Gross revenue', 'Full booking values, including unpaid amounts. Voided, cancelled and rebooked trips are excluded.'],
          ['Recorded costs', 'Expenses recorded for the period, excluding voided entries.'],
          ['After costs', 'Gross revenue minus recorded costs. Cash received can differ. If either period shows a loss, the change is shown in pesos.'],
        ],
      },
    ],
    related: ['export', 'glossary'],
  },
  {
    id: 'import',
    title: 'Import from a spreadsheet',
    summary: 'Bring bookings or packages in from a CSV file, with a preview first.',
    pages: ['/bookings', '/packages'],
    access: '/bookings',
    keywords: 'import csv spreadsheet excel sheet upload file history bulk add',
    blocks: [
      {
        kind: 'steps',
        items: [
          'Save the sheet as a CSV file.',
          'Choose the three dots above the list, then Import from a file, and pick the file.',
          'Check the preview: what will be imported, what is already in the system, and any rows that cannot be read. Nothing is saved yet.',
          'Choose Import to add them.',
        ],
      },
      {
        kind: 'list',
        items: [
          'Bookings need date, client, package, destination, passengers and revenue. Imported bookings count as history and do not take seats from packages on sale.',
          'Packages need package, destination and price.',
        ],
      },
    ],
    related: ['export'],
  },
  {
    id: 'export',
    title: 'Export for the accountant',
    summary: 'Download records as CSV files that open in a spreadsheet.',
    pages: ['/bookings', '/expenses', '/reports', '/packages'],
    access: '/bookings',
    keywords: 'export download csv spreadsheet excel accountant backup file',
    blocks: [
      {
        kind: 'list',
        items: [
          'Bookings: the three dots above the list, then Export bookings. Every booking, with voided ones marked.',
          'Packages: the three dots above the list, then Export packages.',
          'Expenses, for owners and admins: the three dots above the list, then Export expenses, for the period chosen on the page.',
          'Reports, for owners and admins: Export CSV, for the period chosen on the page.',
        ],
      },
    ],
  },
  {
    id: 'team',
    title: 'Give someone access',
    summary: 'Add accounts, choose what each person can open, and suspend access.',
    pages: ['/team'],
    access: '/team',
    keywords: 'team account user staff admin owner access level role password suspend reactivate sign in login',
    blocks: [
      {
        kind: 'terms',
        items: [
          ['Owner / Management', 'Everything, including Team & access.'],
          ['Admin', 'Everything except Team & access.'],
          ['Staff', 'Records bookings, moves them along, cancels and rebooks. Sees packages, but never the forecast. Voids, refunds, confirmed prices and package changes need an Admin or the Owner.'],
        ],
      },
      {
        kind: 'list',
        items: [
          'New accounts start as Staff, with a temporary password you share privately.',
          'Changing someone’s access, suspending them or setting a new password signs them out straight away.',
          'Nobody can change their own access or suspend themselves, and there is always one active owner.',
        ],
      },
    ],
  },
  {
    id: 'search',
    title: 'Find anything quickly',
    summary: 'Jump to any page, action or record from one search.',
    pages: [],
    keywords: 'search find jump go command palette ctrl k recent quick open',
    blocks: [
      {
        kind: 'steps',
        items: [
          'Press Ctrl+K (⌘K on a Mac), or choose Search.',
          'Type part of a client, package, expense, ID or page name, then press Enter.',
          'With nothing typed, it lists what you opened recently.',
          'If a group could not be searched, you can still open other matches. Choose Retry to check the missing records.',
          'Press Escape to return to the field you were using before you opened Search.',
        ],
      },
      {
        kind: 'text',
        text: 'Filters on every list are kept in the address, so a filtered list can be bookmarked or sent to someone.',
      },
    ],
    related: ['shortcuts'],
  },
  {
    id: 'install',
    title: 'Install ProphetOps on a phone or computer',
    summary: 'Open it from the home screen like an app, in its own window.',
    pages: [],
    keywords: 'install app phone android iphone ipad home screen add shortcut icon desktop pwa offline connection',
    blocks: [
      {
        kind: 'terms',
        items: [
          ['Android phone', 'In Chrome, open the account menu and choose Install ProphetOps, or open Chrome’s ⋮ menu and choose Install app (or Add to Home screen).'],
          ['iPhone or iPad', 'In Safari, tap Share, then Add to Home Screen, then Add.'],
          ['Computer', 'In Chrome or Edge, choose Install ProphetOps in the account menu, or the install icon at the end of the address bar.'],
        ],
      },
      {
        kind: 'text',
        text: 'The installed app is the same ProphetOps: sign in the same way, with the same access. It still needs an internet connection. Records and figures always come from the server, so they are never out of date; without a connection it says so instead of showing old ones.',
      },
    ],
    related: ['shortcuts'],
  },
  {
    id: 'shortcuts',
    title: 'Keyboard shortcuts',
    summary: 'Keys for the things done most often.',
    pages: [],
    keywords: 'keyboard shortcuts keys hotkeys fast quick',
    blocks: [
      {
        kind: 'keys',
        items: [
          [['Ctrl', 'K'], 'Search everything, from any page'],
          [['/'], 'Search the list on Bookings, Packages, Expenses or Team & access'],
          [['N'], 'Add a record on this page'],
          [['E'], 'Edit the record that is open'],
          [['G', 'then', 'H'], 'Go to Home (B Bookings, P Packages, E Expenses, R Reports, T Team)'],
          [['Ctrl', 'Z'], 'Undo the last change while its notice shows'],
          [['Shift', 'click'], 'Tick a run of rows'],
          [['Esc'], 'Close a panel, menu or search'],
          [['?'], 'Open this help'],
        ],
      },
      {
        kind: 'text',
        text: 'On a Mac, use ⌘ where Ctrl is shown. Shortcuts wait while you are typing in a field.',
      },
    ],
  },
  {
    id: 'glossary',
    title: 'Words used here',
    summary: 'What the figures and labels mean.',
    pages: [],
    keywords: 'glossary meaning definition terms booked value revenue after costs likely range average miss voided pending reserved',
    blocks: [
      {
        kind: 'terms',
        items: [
          ['Revenue', 'Gross booking revenue, without voided, cancelled or rebooked bookings.'],
          ['Booked value', 'The full price of the bookings shown. For payment follow-up, check receipts to find the balance because partial amounts are not tracked.'],
          ['Revenue after costs', 'Revenue less recorded expenses. Not accounting profit.'],
          ['By booking date', 'Counted in the month the booking was made, not the month of travel.'],
          ['Likely range', 'The forecast’s 80% range: the real figure should land inside it in about 8 months out of 10.'],
          ['Average error', 'On Home, the average size of errors in tests on previously unseen months. Fit on recorded months measures how closely the model matched the records it learned from.'],
          ['Cancelled and Rebooked', 'Plans changed. Kept on record, but left out of every total and the forecast.'],
          ['Voided', 'A mistake. Kept with its history, but left out of every total and the forecast.'],
          ['Pending', 'For a payment, nothing paid yet; for an expense, still owed; for a booking, not yet reserved or confirmed.'],
        ],
      },
    ],
  },
];

export function topicById(id: string): HelpTopic | undefined {
  return helpTopics.find((topic) => topic.id === id);
}

/** The text a topic is searched on: its title, summary, words people might use, and its body. */
export function topicText(topic: HelpTopic): string {
  const body = topic.blocks
    .map((block) => {
      switch (block.kind) {
        case 'text':
          return block.text;
        case 'steps':
        case 'list':
          return block.items.join(' ');
        case 'terms':
          return block.items.map(([term, meaning]) => `${term} ${meaning}`).join(' ');
        case 'keys':
          return block.items.map(([keys, meaning]) => `${keys.join(' ')} ${meaning}`).join(' ');
      }
    })
    .join(' ');
  return `${topic.title} ${topic.summary} ${topic.keywords} ${body}`.toLowerCase();
}
