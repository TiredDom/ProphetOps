using ProphetOps.Data;
using ProphetOps.Domain;

namespace ProphetOps.Api;

/// The seats on a package. A booking takes its passengers from the open seats when it is made.
/// While it is Pending or Reserved they are on hold (the package's ReservedCount); once it is
/// confirmed they are sold. Cancelling, rebooking or voiding gives them back from where they are.
public sealed class BookingMutationService(AppDbContext db, IBusinessClock clock)
{
    public void Take(int? packageId, int passengers, string step)
    {
        if (Find(packageId) is not { } package) return;
        if (passengers < 1 || package.AvailableSlots < passengers) throw new MutationConflictException();
        package.AvailableSlots -= passengers;
        Add(package, step, passengers);
        package.LastUpdatedAt = clock.Today;
    }

    public void Give(int? packageId, int passengers, string step)
    {
        if (Find(packageId) is not { } package) return;
        if (passengers < 1 || package.AvailableSlots < 0
            || (long)package.AvailableSlots + passengers > int.MaxValue) throw new MutationConflictException();
        Add(package, step, -passengers);
        package.AvailableSlots += passengers;
        package.LastUpdatedAt = clock.Today;
    }

    /// Confirming a booking sells the seats it held; a step back from Confirmed holds them again.
    public void Move(int? packageId, int passengers, string from, string to)
    {
        if (BookingFlow.IsOnHold(from) == BookingFlow.IsOnHold(to)) return;
        if (Find(packageId) is not { } package) return;
        Add(package, from, -passengers);
        Add(package, to, passengers);
        package.LastUpdatedAt = clock.Today;
    }

    private TravelPackage? Find(int? packageId) =>
        packageId is int id ? db.TravelPackages.Find(id) ?? throw new MutationConflictException() : null;

    private static void Add(TravelPackage package, string step, int passengers)
    {
        var onHold = BookingFlow.IsOnHold(step);
        var count = (long)(onHold ? package.ReservedCount : package.SoldCount) + passengers;
        if (count < 0 || count > int.MaxValue) throw new MutationConflictException();
        if (onHold) package.ReservedCount = (int)count;
        else package.SoldCount = (int)count;
    }
}
