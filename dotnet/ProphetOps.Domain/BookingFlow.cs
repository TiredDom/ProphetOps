namespace ProphetOps.Domain;

/// A booking moves through the steps in order, one at a time. Cancelled and Rebooked are the ways
/// out before Completed. Voiding is separate: it is for records made by mistake.
public static class BookingFlow
{
    public const string Pending = "Pending";
    public const string Reserved = "Reserved";
    public const string Confirmed = "Confirmed";
    public const string Completed = "Completed";
    public const string Cancelled = "Cancelled";
    public const string Rebooked = "Rebooked";

    public const string Paid = "Paid";
    public const string PartiallyPaid = "Partially Paid";
    public const string Refunded = "Refunded";

    public static readonly IReadOnlyList<string> Steps = [Pending, Reserved, Confirmed, Completed];

    /// Refunded is not here: it is set on a cancelled booking, never picked on an open one.
    public static readonly IReadOnlyList<string> Payments = [Paid, PartiallyPaid, Pending];

    /// How many steps forward (or back, when negative) a change is; null when either is not a step.
    public static int? Distance(string from, string to)
    {
        var start = Steps.ToList().IndexOf(from);
        var end = Steps.ToList().IndexOf(to);
        return start < 0 || end < 0 ? null : end - start;
    }

    /// Once confirmed, the package, passengers and price are agreed with the client.
    public static bool IsPriceAgreed(string status) => status is Confirmed or Completed;

    /// Until a booking is confirmed its seats are on hold: taken from the open seats, not yet sold.
    public static bool IsOnHold(string status) => status is Pending or Reserved;
}
