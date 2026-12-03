using ProphetOps.Domain;

namespace ProphetOps.Api;

/// Rewrites a copy of the records so the last three months and the running one read as a good or
/// a slow season. Earlier months stay as recorded, which is what the season is compared with.
/// It only ever touches the copy it is given.
public static class DemoSeason
{
    public const string Good = "good";
    public const string Slow = "slow";
    public const string Note = "Demo view only; not a real booking.";

    private const int MonthsBack = 3;
    private const double GoodRevenue = 1.45;
    private const double SlowRevenue = 0.55;

    public static bool IsSeason(string? value) => value is Good or Slow;

    public static void Apply(string season, DateOnly today, List<Booking> bookings, List<TravelPackage> packages, List<Expense> expenses)
    {
        var good = season == Good;
        var running = new DateOnly(today.Year, today.Month, 1);

        for (var month = running.AddMonths(-MonthsBack); month <= running; month = month.AddMonths(1))
        {
            if (good) AddBookings(month, today, bookings);
            else DropBookings(month, bookings);

            foreach (var expense in expenses.Where(e => e.VoidedAt is null && SameMonth(e.ExpenseDate, month) && e.Category == "Tour operations"))
            {
                // Tour costs follow the bookings, though never quite as far down.
                expense.Amount = (int)Math.Round(expense.Amount * (good ? 1.35 : 0.7) / 1000) * 1000;
            }
        }

        if (good) CollectPayments(bookings);
        else DelayPayments(bookings, running.AddMonths(-MonthsBack));

        foreach (var package in packages)
        {
            var before = package.AvailableSlots;
            package.AvailableSlots = good ? Math.Max(1, (int)(before * 0.4)) : before + 12;
            package.SoldCount = Math.Max(0, package.SoldCount + before - package.AvailableSlots);
            package.Status = package.AvailableSlots switch { <= 5 => "Critical", <= 12 => "Low", _ => "Normal" };
        }
    }

    private static bool SameMonth(DateOnly date, DateOnly month) => date.Year == month.Year && date.Month == month.Month;

    private static List<Booking> Live(List<Booking> bookings, DateOnly month) =>
        bookings.Where(b => b.VoidedAt is null && SameMonth(b.BookingDate, month)).OrderBy(b => b.Id).ToList();

    private static void AddBookings(DateOnly month, DateOnly today, List<Booking> bookings)
    {
        var recorded = Live(bookings, month);
        // A month with nothing recorded borrows the shape of the same month a year earlier.
        var source = recorded.Count > 0 ? recorded : Live(bookings, month.AddYears(-1));
        if (source.Count == 0) return;

        var lastDay = SameMonth(today, month) ? today.Day : DateTime.DaysInMonth(month.Year, month.Month);
        var target = source.Sum(b => (long)b.GrossRevenue) * GoodRevenue - recorded.Sum(b => (long)b.GrossRevenue);
        var clients = bookings.Where(b => b.VoidedAt is null).Select(b => b.Client).Distinct().Order(StringComparer.Ordinal).ToList();
        var nextId = bookings.Max(b => b.Id) + 1;
        long added = 0;

        for (var i = 0; added < target && i < source.Count * 2; i++)
        {
            var like = source[i % source.Count];
            if (added + like.GrossRevenue / 2.0 > target) continue;
            bookings.Add(new Booking
            {
                Id = nextId,
                Code = $"DEMO-{nextId:0000}",
                BookingDate = new DateOnly(month.Year, month.Month, 1 + (like.BookingDate.Day + 6 + i) % lastDay),
                PassengerCount = like.PassengerCount,
                Client = clients[(nextId * 7) % clients.Count],
                PackageName = like.PackageName,
                EntryType = "Custom quotation",
                Destination = like.Destination,
                GrossRevenue = like.GrossRevenue,
                PaymentStatus = "Paid",
                BookingStatus = "Confirmed",
                StaffAssigned = like.StaffAssigned,
                Source = "Demonstration",
                Notes = Note,
            });
            added += like.GrossRevenue;
            nextId++;
        }
    }

    private static void DropBookings(DateOnly month, List<Booking> bookings)
    {
        var recorded = Live(bookings, month);
        var excess = recorded.Sum(b => (long)b.GrossRevenue) * (1 - SlowRevenue);
        long dropped = 0;
        foreach (var booking in recorded.OrderByDescending(b => b.GrossRevenue).ThenBy(b => b.Id))
        {
            if (dropped + booking.GrossRevenue > excess * 1.1) continue;
            bookings.Remove(booking);
            dropped += booking.GrossRevenue;
        }
    }

    /// A good season pays up: only the newest few bookings are still waiting.
    private static void CollectPayments(List<Booking> bookings)
    {
        foreach (var booking in Unpaid(bookings).OrderByDescending(b => b.BookingDate).ThenBy(b => b.Id).Skip(4))
            booking.PaymentStatus = "Paid";
    }

    /// A slow one pays late: every second recent booking that had been paid is waiting again.
    private static void DelayPayments(List<Booking> bookings, DateOnly from)
    {
        var paid = bookings.Where(b => b.VoidedAt is null && b.BookingDate >= from && b.PaymentStatus == "Paid").OrderBy(b => b.Id).ToList();
        for (var i = 0; i < paid.Count; i += 2) paid[i].PaymentStatus = "Pending";
    }

    private static IEnumerable<Booking> Unpaid(List<Booking> bookings) =>
        bookings.Where(b => b.VoidedAt is null && b.PaymentStatus != "Paid");
}
