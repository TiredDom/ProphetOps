using ProphetOps.Domain;

namespace ProphetOps.Api;

/// Rewrites a copy of the records so the agency reads as steadily growing (good) or steadily
/// shrinking (slow). Each has its own history, because the forecast repeats the pattern of the
/// months it is given: the same months made larger or smaller would give the same line again.
/// It only ever touches the copy it is given.
public static class DemoSeason
{
    public const string Good = "good";
    public const string Slow = "slow";
    public const string Note = "Demo view only; not a real booking.";

    // How a month compares with the agency's usual one. Both seasons start level, then part ways.
    private const double Start = 0.8;
    private const int MonthsMoving = 15;
    private const double Ripple = 0.05;

    private sealed record Path(double End, double RippleStep);

    private static readonly Path GoodPath = new(1.8, 1.7);
    private static readonly Path SlowPath = new(0.3, 2.4);

    public static bool IsSeason(string? value) => value is Good or Slow;

    public static void Apply(string season, DateOnly today, List<Booking> bookings, List<TravelPackage> packages, List<Expense> expenses)
    {
        var good = season == Good;
        var running = new DateOnly(today.Year, today.Month, 1);

        if (bookings.Any(b => b.VoidedAt is null && b.BookingDate < running))
            RewriteMonths(good ? GoodPath : SlowPath, today, running, bookings, expenses);

        if (good) CollectPayments(bookings);
        else DelayPayments(bookings, running.AddMonths(-12));

        foreach (var package in packages)
        {
            var before = package.AvailableSlots;
            package.AvailableSlots = good ? Math.Max(1, (int)(before * 0.4)) : before + 12;
            package.SoldCount = Math.Max(0, package.SoldCount + before - package.AvailableSlots);
            package.Status = package.AvailableSlots switch { <= 5 => "Critical", <= 12 => "Low", _ => "Normal" };
        }
    }

    private static void RewriteMonths(Path path, DateOnly today, DateOnly running, List<Booking> bookings, List<Expense> expenses)
    {
        var first = bookings.Where(b => b.VoidedAt is null).Min(b => b.BookingDate);
        first = new DateOnly(first.Year, first.Month, 1);
        var finished = (running.Year - first.Year) * 12 + running.Month - first.Month;

        // The usual month is the average of the last year on record.
        var year = bookings.Where(b => b.VoidedAt is null && b.BookingDate < running && b.BookingDate >= running.AddMonths(-12)).ToList();
        if (year.Count == 0) return;
        var months = Math.Min(12, finished);
        var usualRevenue = year.Sum(b => (double)b.GrossRevenue) / months;
        var usualPassengers = year.Sum(b => (double)b.PassengerCount) / months;
        var usualBookings = year.Count / (double)months;

        var like = year.OrderBy(b => b.Id).ToList();
        var clients = like.Select(b => b.Client).Distinct().Order(StringComparer.Ordinal).ToList();
        var nextId = bookings.Max(b => b.Id) + 1;

        for (var i = 0; i <= finished; i++)
        {
            var month = first.AddMonths(i);
            var moved = Math.Clamp((i - (finished - 1.0 - MonthsMoving)) / MonthsMoving, 0, 1);
            var share = (Start + (path.End - Start) * moved) * (1 + Ripple * Math.Sin(i * path.RippleStep));
            var lastDay = DateTime.DaysInMonth(month.Year, month.Month);
            if (month == running)
            {
                // Only the days so far have happened.
                share *= today.Day / (double)lastDay;
                lastDay = today.Day;
            }

            var live = Live(bookings, month);
            var recorded = live.Sum(b => (double)b.GrossRevenue);
            var count = Math.Max(1, (int)Math.Round(usualBookings * share));

            // The middling bookings go first, which leaves the month's mix of large and small groups.
            if (live.Count > count)
                foreach (var booking in live.OrderBy(b => b.GrossRevenue).ThenBy(b => b.Id).Skip(count / 2).Take(live.Count - count))
                    bookings.Remove(booking);
            for (var n = live.Count; n < count; n++, nextId++)
                bookings.Add(MadeUp(like[nextId % like.Count], nextId, clients[nextId * 7 % clients.Count], new DateOnly(month.Year, month.Month, 1 + nextId * 11 % lastDay)));

            Reach(Live(bookings, month), usualRevenue * share, usualPassengers * share);

            // Tour costs follow the bookings, though never quite as far.
            if (recorded <= 0) continue;
            var change = 1 + (usualRevenue * share / recorded - 1) * 0.8;
            foreach (var expense in expenses.Where(e => e.VoidedAt is null && SameMonth(e.ExpenseDate, month) && e.Category == "Tour operations"))
                expense.Amount = (int)Math.Round(expense.Amount * change / 1000) * 1000;
        }
    }

    private static Booking MadeUp(Booking like, int id, string client, DateOnly date) => new()
    {
        Id = id,
        Code = $"DEMO-{id:0000}",
        BookingDate = date,
        PassengerCount = like.PassengerCount,
        Client = client,
        PackageName = like.PackageName,
        EntryType = "Custom quotation",
        Destination = like.Destination,
        GrossRevenue = like.GrossRevenue,
        PaymentStatus = "Paid",
        BookingStatus = "Confirmed",
        StaffAssigned = like.StaffAssigned,
        Source = "Demonstration",
        Notes = Note,
    };

    /// Whole bookings only come near a month's totals; larger or smaller groups make up the rest.
    private static void Reach(List<Booking> month, double revenue, double passengers)
    {
        var totalRevenue = month.Sum(b => (double)b.GrossRevenue);
        var totalPassengers = month.Sum(b => (double)b.PassengerCount);
        if (totalRevenue <= 0 || totalPassengers <= 0) return;
        foreach (var booking in month)
        {
            booking.GrossRevenue = (int)Math.Round(booking.GrossRevenue * revenue / totalRevenue / 100) * 100;
            booking.PassengerCount = Math.Max(1, (int)Math.Round(booking.PassengerCount * passengers / totalPassengers));
        }
    }

    private static bool SameMonth(DateOnly date, DateOnly month) => date.Year == month.Year && date.Month == month.Month;

    private static List<Booking> Live(List<Booking> bookings, DateOnly month) =>
        bookings.Where(b => b.VoidedAt is null && SameMonth(b.BookingDate, month)).OrderBy(b => b.Id).ToList();

    /// A good season pays up: only the newest few bookings are still waiting.
    private static void CollectPayments(List<Booking> bookings)
    {
        foreach (var booking in Unpaid(bookings).OrderByDescending(b => b.BookingDate).ThenBy(b => b.Id).Skip(4))
            booking.PaymentStatus = "Paid";
    }

    /// A slow one pays late: every second booking of the last year that had been paid is waiting again.
    private static void DelayPayments(List<Booking> bookings, DateOnly from)
    {
        var paid = bookings.Where(b => b.VoidedAt is null && b.BookingDate >= from && b.PaymentStatus == "Paid").OrderBy(b => b.Id).ToList();
        for (var i = 0; i < paid.Count; i += 2) paid[i].PaymentStatus = "Pending";
    }

    private static IEnumerable<Booking> Unpaid(List<Booking> bookings) =>
        bookings.Where(b => b.VoidedAt is null && b.PaymentStatus != "Paid");
}
