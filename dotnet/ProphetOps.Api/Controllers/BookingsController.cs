using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ProphetOps.Data;
using ProphetOps.Domain;

namespace ProphetOps.Api.Controllers;

[ApiController]
[Route("api/bookings")]
[Authorize(Policy = "Bookings")]
[ServiceFilter(typeof(MutationTransaction))]
public class BookingsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly BookingMutationService _mutations;
    private readonly IBusinessClock _clock;

    public BookingsController(AppDbContext db, BookingMutationService mutations, IBusinessClock clock)
    {
        _db = db;
        _mutations = mutations;
        _clock = clock;
    }

    private bool ManagesRecords => Roles.CanAccess(User.FindFirst(ClaimTypes.Role)?.Value, Roles.ManageRecords);

    private static Dictionary<string, string> Problem(string field, string message) => new() { [field] = message };

    [HttpGet]
    public IActionResult Index()
    {
        var bookings = _db.Bookings
            .OrderByDescending(b => b.BookingDate)
            .ThenByDescending(b => b.Id)
            .ToList()
            .Select(Dto);

        var alerts = _db.CurrentSlotAlerts();
        var packages = _db.TravelPackages
            .OrderBy(p => p.Code)
            .ToList()
            .Select(p => new
            {
                id = p.Code,
                backendId = p.Id,
                revision = p.Revision,
                packageName = p.PackageName,
                destination = p.Destination,
                duration = p.Duration,
                basePrice = p.BasePrice,
                inclusions = p.Inclusions,
                availableSlots = p.AvailableSlots,
                soldCount = p.SoldCount,
                reservedCount = p.ReservedCount,
                status = alerts.StatusOf(p.AvailableSlots),
            });

        return Ok(new { bookings, packages });
    }

    [HttpPost]
    public IActionResult Store([FromBody] BookingRequest request)
    {
        var errors = Validate(request);
        if (request.BookingStatus is not null and not BookingFlow.Pending)
            errors.TryAdd("bookingStatus", "A new booking starts as Pending, then moves one step at a time.");
        CheckYear(request, errors);
        if (errors.Count > 0) return BadRequest(errors);
        var packageErrors = ValidatePackageReference(request);
        if (packageErrors.Count > 0) return BadRequest(packageErrors);
        if (_db.Bookings.Any(b => b.Code == request.Id))
            return Conflict(new { code = "duplicate_code", message = "Booking ID already exists. Check the saved booking before trying again." });

        var stock = ValidateAvailability(request, null);
        if (stock.Count > 0) return Conflict(stock);

        var unusual = UnusualRevenue(request, null);
        if (unusual is not null) return Conflict(new { code = "unusual_revenue", message = unusual });
        if (Twin(request) is { } twin)
            return Conflict(new { code = "possible_duplicate", message = $"{twin} has the same client, trip and dates. Save again if this is a separate booking." });

        var booking = new Booking();
        Apply(booking, request);
        _db.Bookings.Add(booking);

        _mutations.Take(booking.TravelPackageId, booking.PassengerCount, booking.BookingStatus);

        AuditLog.Record(_db, User, AuditLog.Created, "Booking", booking.Code,
            $"{booking.Client}, {booking.PassengerCount} pax, P{booking.GrossRevenue:N0}");
        _db.SaveChanges();

        return Ok(Dto(booking));
    }

    [HttpPut("{code}")]
    public IActionResult Update(string code, [FromBody] BookingRequest request)
    {
        var booking = _db.Bookings.SingleOrDefault(b => b.Code == code);
        if (booking is null) return NotFound();
        if (request.Revision != booking.Revision) return MutationTransaction.Stale();
        if (request.Id != code) return BadRequest(new { id = "Booking ID cannot be changed." });
        if (booking.ClosedAt is not null)
            return BadRequest(Problem("id", $"This booking is {booking.BookingStatus.ToLowerInvariant()}. It has to be reopened before it can be changed."));

        request = request with { BookingStatus = request.BookingStatus ?? booking.BookingStatus };
        var errors = Validate(request);
        if (request.Ds != Iso(booking.BookingDate)) CheckYear(request, errors);
        if (errors.Count > 0) return BadRequest(errors);
        if (StepProblem(booking.BookingStatus, request.BookingStatus, ReadDate(request.TravelDate), request.PaymentStatus) is { } step)
            return BadRequest(Problem("bookingStatus", step));
        if (booking is { BookingStatus: BookingFlow.Completed, PaymentStatus: BookingFlow.Paid }
            && request is { BookingStatus: BookingFlow.Completed, PaymentStatus: not BookingFlow.Paid })
            return BadRequest(Problem("paymentStatus", "A completed booking stays paid. An Admin or the Owner can move it back to Confirmed first."));
        if (!ManagesRecords && BookingFlow.IsPriceAgreed(booking.BookingStatus))
        {
            var locked = AgreedChanges(booking, request);
            if (locked.Count > 0) return StatusCode(StatusCodes.Status403Forbidden, locked);
        }
        var packageErrors = ValidatePackageReference(request);
        if (packageErrors.Count > 0) return BadRequest(packageErrors);

        var stock = ValidateAvailability(request, booking);
        if (!booking.IsVoided && stock.Count > 0) return Conflict(stock);

        var unusual = UnusualRevenue(request, booking);
        if (unusual is not null) return Conflict(new { code = "unusual_revenue", message = unusual });

        var previousPackageId = booking.TravelPackageId;
        var previousPassengers = booking.PassengerCount;
        var before = (booking.Client, booking.PassengerCount, booking.GrossRevenue,
            booking.PaymentStatus, booking.BookingStatus, booking.Destination, Travel: Iso(booking.TravelDate));

        Apply(booking, request);

        // The seats go back from where they were, and are taken again for the booking as it is now:
        // a step to Confirmed sells the seats it held, and a step back holds them again.
        if (!booking.IsVoided)
        {
            _mutations.Give(previousPackageId, previousPassengers, before.BookingStatus);
            _mutations.Take(booking.TravelPackageId, booking.PassengerCount, booking.BookingStatus);
        }

        var changed = AuditLog.Difference(
            ("Client", before.Client, booking.Client),
            ("Passengers", before.PassengerCount, booking.PassengerCount),
            ("Revenue", before.GrossRevenue, booking.GrossRevenue),
            ("Payment", before.PaymentStatus, booking.PaymentStatus),
            ("Status", before.BookingStatus, booking.BookingStatus),
            ("Destination", before.Destination, booking.Destination),
            ("Travel date", before.Travel, Iso(booking.TravelDate)));
        if (changed is not null)
            AuditLog.Record(_db, User, AuditLog.Updated, "Booking", booking.Code, changed);

        _db.SaveChanges();

        return Ok(Dto(booking));
    }

    [HttpPost("{code}/void")]
    [Authorize(Policy = Roles.ManageRecords)]
    public IActionResult Void(string code, [FromBody] VoidRequest request)
    {
        var booking = _db.Bookings.SingleOrDefault(b => b.Code == code);
        if (booking is null) return NotFound();
        if (booking.IsVoided) return BadRequest(new Dictionary<string, string> { ["reason"] = "This booking is already voided." });

        if (string.IsNullOrWhiteSpace(request.Reason))
            return BadRequest(new Dictionary<string, string> { ["reason"] = "Say why this is being voided." });
        if (request.Revision != booking.Revision) return MutationTransaction.Stale();

        booking.VoidedAt = DateTime.UtcNow;
        booking.VoidedBy = User.FindFirst(ClaimTypes.Email)?.Value;
        booking.VoidReason = request.Reason.Trim();

        // The seats go back, unless cancelling or rebooking already gave them back.
        if (booking.ClosedAt is null) _mutations.Give(booking.TravelPackageId, booking.PassengerCount, booking.BookingStatus);

        AuditLog.Record(_db, User, AuditLog.Voided, "Booking", booking.Code, booking.VoidReason);
        _db.SaveChanges();

        return Ok(Dto(booking));
    }

    [HttpPost("{code}/restore")]
    [Authorize(Policy = Roles.ManageRecords)]
    public IActionResult Restore(string code, [FromBody] RevisionRequest request)
    {
        var booking = _db.Bookings.SingleOrDefault(b => b.Code == code);
        if (booking is null) return NotFound();
        if (!booking.IsVoided) return BadRequest(new Dictionary<string, string> { ["reason"] = "This booking is not voided." });
        if (request.Revision != booking.Revision) return MutationTransaction.Stale();

        if (booking.ClosedAt is null)
        {
            if (ReturnProblem(booking) is { } problem) return problem;
            _mutations.Take(booking.TravelPackageId, booking.PassengerCount, booking.BookingStatus);
        }

        booking.VoidedAt = null;
        booking.VoidedBy = null;
        booking.VoidReason = null;

        AuditLog.Record(_db, User, AuditLog.Restored, "Booking", booking.Code);
        _db.SaveChanges();

        return Ok(Dto(booking));
    }

    [HttpPost("{code}/cancel")]
    public IActionResult Cancel(string code, [FromBody] VoidRequest request)
    {
        var booking = _db.Bookings.SingleOrDefault(b => b.Code == code);
        if (booking is null) return NotFound();
        if (string.IsNullOrWhiteSpace(request.Reason)) return BadRequest(Problem("reason", "Say why this is being cancelled."));
        if (request.Revision != booking.Revision) return MutationTransaction.Stale();
        if (CloseProblem(booking) is { } problem) return BadRequest(Problem("reason", problem));

        Close(booking, BookingFlow.Cancelled, request.Reason);
        AuditLog.Record(_db, User, AuditLog.Cancelled, "Booking", booking.Code, booking.CloseReason);
        _db.SaveChanges();

        return Ok(Dto(booking));
    }

    /// Closes the booking and makes a new one in its place. Both keep a link to the other, so the
    /// change of plan can be followed, and only the new one counts.
    [HttpPost("{code}/rebook")]
    public IActionResult Rebook(string code, [FromBody] RebookRequest request)
    {
        var booking = _db.Bookings.SingleOrDefault(b => b.Code == code);
        if (booking is null) return NotFound();
        if (string.IsNullOrWhiteSpace(request.Reason)) return BadRequest(Problem("reason", "Say why this is being rebooked."));
        if (ReadDate(request.TravelDate) is not { } travel || travel < _clock.Today)
            return BadRequest(Problem("travelDate", "Choose a new travel date, today or later."));
        if (string.IsNullOrWhiteSpace(request.NewId)) return BadRequest(Problem("newId", "Enter a booking ID for the new booking."));
        if (request.Revision != booking.Revision) return MutationTransaction.Stale();
        if (CloseProblem(booking) is { } problem) return BadRequest(Problem("reason", problem));
        if (_db.Bookings.Any(b => b.Code == request.NewId))
            return Conflict(new { code = "duplicate_code", message = "The new booking's ID was just taken. Try again." });

        var replacement = new Booking
        {
            Code = request.NewId,
            // The sale was made when it was made, so past months keep their figures.
            BookingDate = booking.BookingDate,
            TravelDate = travel,
            PassengerCount = booking.PassengerCount,
            Client = booking.Client,
            TravelPackageId = booking.TravelPackageId,
            PackageName = booking.PackageName,
            PackageCode = booking.PackageCode,
            EntryType = booking.EntryType,
            Destination = booking.Destination,
            GrossRevenue = booking.GrossRevenue,
            PaymentStatus = booking.PaymentStatus,
            BookingStatus = booking.BookingStatus,
            StaffAssigned = booking.StaffAssigned,
            Source = booking.Source,
            Notes = booking.Notes,
            RebookedFrom = booking.Code,
        };

        if (request.PackageId != booking.PackageCode)
        {
            var package = _db.TravelPackages.SingleOrDefault(p => p.Code == request.PackageId);
            if (package is null) return BadRequest(Problem("packageId", "Choose a package that still exists."));
            var price = (long)package.BasePrice * booking.PassengerCount;
            if (price > int.MaxValue) return BadRequest(Problem("packageId", "That package's price is too large for this booking."));
            replacement.TravelPackageId = package.Id;
            replacement.PackageName = package.PackageName;
            replacement.PackageCode = package.Code;
            replacement.EntryType = "Package preset";
            replacement.Source = "Package preset";
            replacement.Destination = package.Destination;
            replacement.GrossRevenue = (int)price;
            // What was paid in full no longer covers a dearer trip.
            if (replacement.PaymentStatus == BookingFlow.Paid && price > booking.GrossRevenue)
                replacement.PaymentStatus = BookingFlow.PartiallyPaid;
        }

        // The old seats are given back first, so the same package can take the booking again.
        Close(booking, BookingFlow.Rebooked, request.Reason);
        booking.RebookedTo = replacement.Code;
        if (SeatProblem(replacement) is { } seats) return Conflict(Problem("packageId", seats));
        _mutations.Take(replacement.TravelPackageId, replacement.PassengerCount, replacement.BookingStatus);
        _db.Bookings.Add(replacement);

        AuditLog.Record(_db, User, AuditLog.Rebooked, "Booking", booking.Code, $"As {replacement.Code}, travelling {Iso(travel)}. {booking.CloseReason}");
        AuditLog.Record(_db, User, AuditLog.Created, "Booking", replacement.Code, $"Rebooked from {booking.Code}");
        _db.SaveChanges();

        return Ok(new { closed = Dto(booking), created = Dto(replacement) });
    }

    [HttpPost("{code}/reopen")]
    [Authorize(Policy = Roles.ManageRecords)]
    public IActionResult Reopen(string code, [FromBody] RevisionRequest request)
    {
        var booking = _db.Bookings.SingleOrDefault(b => b.Code == code);
        if (booking is null) return NotFound();
        if (request.Revision != booking.Revision) return MutationTransaction.Stale();
        if (booking.ClosedAt is null || booking.IsVoided)
            return BadRequest(Problem("reason", "Only a cancelled or rebooked booking can be reopened."));
        if (ReturnProblem(booking) is { } problem) return problem;

        booking.BookingStatus = booking.StatusBeforeClose ?? BookingFlow.Pending;
        // The money went back to the client, so the reopened booking is waiting to be paid.
        if (booking.PaymentStatus == BookingFlow.Refunded) booking.PaymentStatus = BookingFlow.Pending;
        booking.ClosedAt = null;
        booking.ClosedBy = null;
        booking.CloseReason = null;
        booking.StatusBeforeClose = null;
        booking.RebookedTo = null;
        _mutations.Take(booking.TravelPackageId, booking.PassengerCount, booking.BookingStatus);

        AuditLog.Record(_db, User, AuditLog.Reopened, "Booking", booking.Code);
        _db.SaveChanges();

        return Ok(Dto(booking));
    }

    /// Marks a cancelled booking refunded, or puts its payment back when that was a mistake.
    [HttpPost("{code}/refund")]
    [Authorize(Policy = Roles.ManageRecords)]
    public IActionResult Refund(string code, [FromBody] RefundRequest request)
    {
        var booking = _db.Bookings.SingleOrDefault(b => b.Code == code);
        if (booking is null) return NotFound();
        if (request.Revision != booking.Revision) return MutationTransaction.Stale();

        var refunding = request.PaymentStatus == BookingFlow.Refunded;
        var hasMoney = booking.PaymentStatus is BookingFlow.Paid or BookingFlow.PartiallyPaid;
        var undoing = booking.PaymentStatus == BookingFlow.Refunded
            && request.PaymentStatus is BookingFlow.Paid or BookingFlow.PartiallyPaid;
        if (booking.IsVoided || booking.BookingStatus != BookingFlow.Cancelled || !(refunding && hasMoney || undoing))
            return BadRequest(Problem("paymentStatus", "Only a cancelled booking that was paid can be refunded."));

        AuditLog.Record(_db, User, AuditLog.Updated, "Booking", booking.Code, $"Payment {booking.PaymentStatus} → {request.PaymentStatus}");
        booking.PaymentStatus = request.PaymentStatus!;
        _db.SaveChanges();

        return Ok(Dto(booking));
    }

    private static string? CloseProblem(Booking booking)
    {
        if (booking.IsVoided) return "This booking is voided.";
        if (booking.ClosedAt is not null) return $"This booking is already {booking.BookingStatus.ToLowerInvariant()}.";
        return booking.BookingStatus == BookingFlow.Completed ? "This trip is completed, so it can no longer be cancelled or rebooked." : null;
    }

    private void Close(Booking booking, string status, string reason)
    {
        var step = booking.BookingStatus;
        booking.StatusBeforeClose = step;
        booking.BookingStatus = status;
        booking.ClosedAt = DateTime.UtcNow;
        booking.ClosedBy = User.FindFirst(ClaimTypes.Email)?.Value;
        booking.CloseReason = reason.Trim();
        _mutations.Give(booking.TravelPackageId, booking.PassengerCount, step);
    }

    private string? SeatProblem(Booking booking)
    {
        var package = booking.TravelPackageId is int id ? _db.TravelPackages.Find(id) : null;
        return package is not null && package.AvailableSlots < booking.PassengerCount
            ? $"Only {package.AvailableSlots} slots are free, and this booking needs {booking.PassengerCount}."
            : null;
    }

    /// A trip may have been rebooked several times. Only one booking in the chain may count.
    private IActionResult? ReturnProblem(Booking booking)
    {
        const string broken = "The rebooking links are incomplete or inconsistent. Check the booking history.";
        var seen = new HashSet<string> { booking.Code };

        // Reopening an earlier booking clears its outgoing link. Later records keep their
        // history, but cannot return after that link is cleared or points to a different trip.
        var current = booking;
        while (current.RebookedFrom is { } from)
        {
            if (!seen.Add(from)) return Conflict(Problem("reason", broken));
            var previous = _db.Bookings.SingleOrDefault(b => b.Code == from);
            if (previous is null) return Conflict(Problem("reason", broken));
            if (previous.ClosedAt is null || previous.RebookedTo != current.Code)
                return Conflict(Problem("reason", $"This booking replaced {from}, which has since been reopened."));
            current = previous;
        }

        current = booking;
        while (current.RebookedTo is { } to)
        {
            if (!seen.Add(to)) return Conflict(Problem("reason", broken));
            var next = _db.Bookings.SingleOrDefault(b => b.Code == to);
            if (next is null || next.RebookedFrom != current.Code) return Conflict(Problem("reason", broken));
            if (next.IsCounted)
                return BadRequest(Problem("reason", $"{to} took this booking's place. Cancel or void {to} first."));
            current = next;
        }
        // Unlike a historical CSV row, a rebooking made here always has a replacement.
        if (current is { BookingStatus: BookingFlow.Rebooked, StatusBeforeClose: not null })
            return Conflict(Problem("reason", broken));

        return SeatProblem(booking) is { } seats ? Conflict(Problem("reason", seats)) : null;
    }

    /// Steps are taken one at a time, and only an Owner or Admin can take one back.
    private string? StepProblem(string from, string to, DateOnly? travelDate, string? payment)
    {
        if (from == to) return null;
        var distance = BookingFlow.Distance(from, to);
        if (distance is not (1 or -1)) return $"A booking moves one step at a time: {string.Join(", ", BookingFlow.Steps)}.";
        if (distance == -1) return ManagesRecords ? null : "Only an Admin or the Owner can move a booking back a step.";
        if (to != BookingFlow.Completed) return null;
        if (travelDate is null) return "Add the travel date before completing this booking.";
        if (travelDate > _clock.Today) return "The travel date has not come yet, so this booking cannot be completed.";
        return payment == BookingFlow.Paid ? null : "This booking is not fully paid yet, so it cannot be completed.";
    }

    private static Dictionary<string, string> AgreedChanges(Booking booking, BookingRequest request)
    {
        const string ask = "This booking is confirmed. Ask an Admin or the Owner to change this.";
        var errors = new Dictionary<string, string>();
        if (request.GrossRevenue != booking.GrossRevenue) errors["grossRevenue"] = ask;
        if (request.Y != booking.PassengerCount) errors["y"] = ask;
        if (request.PackageId != booking.PackageCode) errors["packageId"] = ask;
        return errors;
    }

    private static string? Iso(DateOnly? date) => date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static DateOnly? ReadDate(string? value) =>
        DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) ? date : null;

    private Dictionary<string, string> ValidateAvailability(BookingRequest request, Booking? existing)
    {
        var errors = new Dictionary<string, string>();
        if (request.PackageId is null) return errors;

        var package = _db.TravelPackages.FirstOrDefault(p => p.Code == request.PackageId);
        if (package is null) return errors;

        var alreadyHeld = existing is not null && existing.IsCounted && existing.TravelPackageId == package.Id
            ? existing.PassengerCount
            : 0;
        var capacity = (long)package.AvailableSlots + alreadyHeld;

        if (request.Y > capacity)
            errors["y"] = capacity == 1
                ? "Only 1 slot is left for this package."
                : $"Only {capacity} slots are left for this package.";

        return errors;
    }

    private Dictionary<string, string> ValidatePackageReference(BookingRequest request)
    {
        var errors = new Dictionary<string, string>();
        if (!string.IsNullOrWhiteSpace(request.PackageId)
            && !_db.TravelPackages.Any(p => p.Code == request.PackageId))
            errors["packageId"] = "Choose a package that still exists.";
        return errors;
    }

    [HttpPost("bulk")]
    public IActionResult Bulk([FromBody] BulkRequest request)
    {
        var step = request.Action switch
        {
            "reserve" => BookingFlow.Reserved,
            "confirm" => BookingFlow.Confirmed,
            "complete" => BookingFlow.Completed,
            _ => null,
        };
        if (request.Ids is null || request.Ids.Length == 0 || (step is null && request.Action != "paid"))
            return BadRequest();

        var bookings = _db.Bookings.Where(b => request.Ids.Contains(b.Code)).ToList();
        if (bookings.Count != request.Ids.Distinct().Count()) return NotFound();
        if (bookings.Any(b => !b.IsCounted || request.Revisions is null
            || !request.Revisions.TryGetValue(b.Code, out var revision) || revision != b.Revision))
            return MutationTransaction.Stale();
        if (step is not null)
        {
            var problem = bookings.Select(b => BookingFlow.Distance(b.BookingStatus, step) < 0
                ? $"Booking {b.Code} is already {b.BookingStatus.ToLowerInvariant()}."
                : StepProblem(b.BookingStatus, step, b.TravelDate, b.PaymentStatus)).FirstOrDefault(p => p is not null);
            if (problem is not null) return BadRequest(Problem("bookingStatus", problem));
        }
        foreach (var booking in bookings)
        {
            if (step is not null)
            {
                var before = booking.BookingStatus;
                booking.BookingStatus = step;
                _mutations.Move(booking.TravelPackageId, booking.PassengerCount, before, step);
                if (before != booking.BookingStatus)
                    AuditLog.Record(_db, User, AuditLog.Updated, "Booking", booking.Code,
                        $"Status {before} → {booking.BookingStatus} (bulk)");
            }
            else
            {
                var before = booking.PaymentStatus;
                booking.PaymentStatus = "Paid";
                if (before != booking.PaymentStatus)
                    AuditLog.Record(_db, User, AuditLog.Updated, "Booking", booking.Code,
                        $"Payment {before} → {booking.PaymentStatus} (bulk)");
            }
        }
        _db.SaveChanges();

        return Ok(new { updated = bookings.Count, bookings = bookings.Select(Dto) });
    }

    private void Apply(Booking booking, BookingRequest request)
    {
        var package = request.PackageId is not null
            ? _db.TravelPackages.FirstOrDefault(p => p.Code == request.PackageId)
            : null;

        booking.Code = request.Id ?? booking.Code;
        booking.BookingDate = DateOnly.Parse(request.Ds!);
        booking.PassengerCount = request.Y;
        booking.Client = request.Client ?? "";
        booking.TravelPackageId = package?.Id;
        booking.PackageName = request.Package ?? "";
        booking.PackageCode = request.PackageId;
        booking.EntryType = request.EntryType ?? "Package preset";
        booking.Destination = request.Destination ?? "";
        booking.GrossRevenue = request.GrossRevenue;
        booking.PaymentStatus = request.PaymentStatus ?? "Pending";
        booking.BookingStatus = request.BookingStatus ?? "Pending";
        booking.StaffAssigned = request.StaffAssigned;
        booking.Source = request.Source ?? "Manual quotation";
        booking.Notes = request.Notes;
        booking.TravelDate = ReadDate(request.TravelDate);
    }

    private static Dictionary<string, string> Validate(BookingRequest request)
    {
        var errors = new Dictionary<string, string>();
        if (string.IsNullOrWhiteSpace(request.Id)) errors["id"] = "Enter a booking ID.";
        if (string.IsNullOrWhiteSpace(request.Ds) || !DateOnly.TryParse(request.Ds, out _))
            errors["ds"] = "Choose the booking date.";
        if (string.IsNullOrWhiteSpace(request.Client))
            errors["client"] = "Enter the client or agency partner.";
        else if (request.Client.Length > 120)
            errors["client"] = "Keep the name to 120 letters or fewer.";
        if (string.IsNullOrWhiteSpace(request.Destination))
            errors["destination"] = "Enter the destination.";
        if (string.IsNullOrWhiteSpace(request.Package))
            errors["package"] = "Enter the package name.";
        if (request.Y < 1)
            errors["y"] = "Passenger count must be at least 1.";
        if (request.GrossRevenue < 0)
            errors["grossRevenue"] = "Revenue must be zero or more.";
        if (request.BookingStatus is not null && !BookingFlow.Steps.Contains(request.BookingStatus))
            errors["bookingStatus"] = $"Choose {string.Join(", ", BookingFlow.Steps)}.";
        if (request.PaymentStatus is not null && !BookingFlow.Payments.Contains(request.PaymentStatus))
            errors["paymentStatus"] = $"Choose {string.Join(", ", BookingFlow.Payments)}.";
        if (!string.IsNullOrWhiteSpace(request.TravelDate))
        {
            if (ReadDate(request.TravelDate) is not { } travel) errors["travelDate"] = "Choose the travel date.";
            else if (DateOnly.TryParse(request.Ds, out var booked) && travel < booked)
                errors["travelDate"] = "The travel date is before the booking date.";
        }
        return errors;
    }

    private const int OldestYears = 5;

    /// Catches a mistyped year. Importing a file is the way to add older history.
    private void CheckYear(BookingRequest request, Dictionary<string, string> errors)
    {
        if (DateOnly.TryParse(request.Ds, out var booked) && booked < _clock.Today.AddYears(-OldestYears))
            errors["ds"] = $"This is more than {OldestYears} years ago. Check the year.";
    }

    /// The code of a booking this one looks like a second copy of.
    private string? Twin(BookingRequest request)
    {
        if (request.ConfirmDuplicate) return null;
        var booked = DateOnly.Parse(request.Ds!);
        var travel = ReadDate(request.TravelDate);
        var client = request.Client!.Trim();
        return _db.Bookings.Where(Booking.Counted)
            .Where(b => b.BookingDate == booked && b.TravelDate == travel && b.PackageName == request.Package)
            .AsEnumerable()
            .FirstOrDefault(b => b.Client.Trim().Equals(client, StringComparison.OrdinalIgnoreCase))?.Code;
    }

    private const int UnusualMultiple = 5;
    private const int UnusualSample = 8;

    /// A mistyped figure passes every other check, and the forecaster reads a spike as seasonal
    /// signal for a year. So an entry far above the usual is queried once before it is saved.
    private string? UnusualRevenue(BookingRequest request, Booking? existing)
    {
        if (request.ConfirmUnusual) return null;
        if (existing is not null && existing.GrossRevenue == request.GrossRevenue) return null;

        var others = _db.Bookings
            .Where(b => existing == null || b.Id != existing.Id)
            .Select(b => (long)b.GrossRevenue)
            .ToList();

        if (others.Count < UnusualSample) return null;

        others.Sort();
        var middle = others.Count / 2;
        var median = others.Count % 2 == 1
            ? others[middle]
            : (others[middle - 1] + others[middle]) / 2;

        if (median <= 0 || request.GrossRevenue < median * UnusualMultiple) return null;

        return $"₱{request.GrossRevenue:N0} is more than {UnusualMultiple} times the usual booking "
            + $"(about ₱{median:N0}). Check for a stray digit, or save again to confirm the amount is right.";
    }

    private static object Dto(Booking b) => new
    {
        id = b.Code,
        backendId = b.Id,
        revision = b.Revision,
        ds = b.BookingDate.ToString("yyyy-MM-dd"),
        y = b.PassengerCount,
        client = b.Client,
        package = b.PackageName,
        packageId = b.PackageCode,
        entryType = b.EntryType,
        destination = b.Destination,
        grossRevenue = b.GrossRevenue,
        paymentStatus = b.PaymentStatus,
        bookingStatus = b.BookingStatus,
        staffAssigned = b.StaffAssigned,
        source = b.Source,
        notes = b.Notes,
        voided = b.VoidedAt != null,
        voidReason = b.VoidReason,
        travelDate = Iso(b.TravelDate),
        closed = b.ClosedAt != null,
        closeReason = b.CloseReason,
        rebookedTo = b.RebookedTo,
        rebookedFrom = b.RebookedFrom,
    };
}
