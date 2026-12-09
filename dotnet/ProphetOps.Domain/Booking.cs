using System.Linq.Expressions;

namespace ProphetOps.Domain;

public class Booking
{
    public int Id { get; set; }
    public int Revision { get; set; } = 1;
    public string Code { get; set; } = "";
    public DateOnly BookingDate { get; set; }
    public int PassengerCount { get; set; }
    public string Client { get; set; } = "";
    public int? TravelPackageId { get; set; }
    public TravelPackage? TravelPackage { get; set; }
    public string PackageName { get; set; } = "";
    public string? PackageCode { get; set; }
    public string EntryType { get; set; } = "Package preset";
    public string Destination { get; set; } = "";
    public int GrossRevenue { get; set; }
    public string PaymentStatus { get; set; } = "Pending";
    public string BookingStatus { get; set; } = "Pending";
    public string? StaffAssigned { get; set; }
    public string Source { get; set; } = "Manual quotation";
    public string? Notes { get; set; }

    public DateTime? VoidedAt { get; set; }
    public string? VoidedBy { get; set; }
    public string? VoidReason { get; set; }

    public DateOnly? TravelDate { get; set; }

    /// Set when the booking was cancelled or rebooked; BookingStatus says which.
    public DateTime? ClosedAt { get; set; }
    public string? ClosedBy { get; set; }
    public string? CloseReason { get; set; }
    /// The step it was at, so reopening puts it back there.
    public string? StatusBeforeClose { get; set; }
    public string? RebookedTo { get; set; }
    public string? RebookedFrom { get; set; }

    public bool IsVoided => VoidedAt is not null;

    /// Voided, cancelled and rebooked bookings hold no seats and are left out of every total.
    public bool IsCounted => VoidedAt is null && ClosedAt is null;

    /// The same rule for a database query.
    public static readonly Expression<Func<Booking, bool>> Counted = b => b.VoidedAt == null && b.ClosedAt == null;
}
