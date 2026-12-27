using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ProphetOps.Domain;

namespace ProphetOps.Data;

public static class DbSeeder
{
    public static void Seed(AppDbContext db, DateOnly today)
    {
        using var transaction = db.Database.BeginTransaction();
        if (db.Users.Any() || db.TravelPackages.Any() || db.Bookings.Any()
            || db.Expenses.Any() || db.AuditEntries.Any()) return;

        SeedUsers(db);
        SeedOperations(db, today);
        db.SaveChanges();

        SeedHistory(db);
        db.SaveChanges();
        transaction.Commit();
    }

    private static void SeedUsers(AppDbContext db)
    {
        var accounts = new (string Name, string Email, string Role, string Password, string Status)[]
        {
            ("Maria Santos", "owner@prophetops.local", Roles.OwnerManagement, "owner123", "Active"),
            ("Admin User", "admin@prophetops.local", Roles.Admin, "admin123", "Active"),
            ("Staff User", "staff@prophetops.local", Roles.Staff, "staff123", "Active"),
            ("Rita Delos Santos", "rita.delossantos@prophetops.local", Roles.Admin, "rita123", "Active"),
            ("Ana Reyes", "ana.reyes@prophetops.local", Roles.Staff, "ana123", "Active"),
            ("Mark Villanueva", "mark.villanueva@prophetops.local", Roles.Staff, "mark123", "Active"),
            ("Joy Tolentino", "joy.tolentino@prophetops.local", Roles.Staff, "joy123", "Active"),
            ("Carlo Mendoza", "carlo.mendoza@prophetops.local", Roles.Staff, "carlo123", "Suspended"),
        };

        foreach (var a in accounts)
        {
            db.Users.Add(new User
            {
                Name = a.Name,
                Email = a.Email,
                Role = a.Role,
                Status = a.Status,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(a.Password),
            });
        }
    }

    // A cancelled booking, voided records and an activity trail, so the audit features are visible in the demonstration.
    private static void SeedHistory(AppDbContext db)
    {
        var owner = db.Users.First(u => u.Role == Roles.OwnerManagement);
        var bookings = db.Bookings.OrderBy(b => b.Id).ToList();
        if (bookings.Count == 0) return;

        var reasons = new[]
        {
            "Duplicate entry - the same booking was recorded twice.",
            "Passenger count typed wrong; re-entered as a new booking.",
        };

        var recent = bookings
            .OrderByDescending(b => b.BookingDate)
            .Skip(4)
            .Take(reasons.Length + 1)
            .ToList();

        var cancelled = recent.Take(1).ToList();
        foreach (var b in cancelled)
        {
            b.StatusBeforeClose = b.BookingStatus;
            b.BookingStatus = BookingFlow.Cancelled;
            b.ClosedAt = b.BookingDate.ToDateTime(new TimeOnly(14, 5)).AddDays(3);
            b.ClosedBy = owner.Email;
            b.CloseReason = "Supplier or airline problem: the airline moved the flight.";
        }

        var voided = recent.Skip(1).ToList();

        for (var i = 0; i < voided.Count; i++)
        {
            voided[i].VoidedAt = voided[i].BookingDate.ToDateTime(new TimeOnly(14, 5)).AddDays(3);
            voided[i].VoidedBy = owner.Email;
            voided[i].VoidReason = reasons[i];
        }

        var entries = new List<AuditEntry>();

        void Record(DateOnly on, int hour, string action, string type, string code, string? summary)
        {
            entries.Add(new AuditEntry
            {
                At = on.ToDateTime(new TimeOnly(hour, (code.Length * 7) % 60)),
                Actor = owner.Email,
                ActorName = owner.Name,
                Action = action,
                EntityType = type,
                EntityCode = code,
                Summary = summary,
            });
        }

        foreach (var b in bookings)
        {
            Record(b.BookingDate, 9, "Created", "Booking", b.Code,
                $"{b.Client} - {b.PackageName}, {b.PassengerCount} pax");
        }

        foreach (var b in bookings.Where((_, i) => i % 17 == 0))
        {
            Record(b.BookingDate.AddDays(1), 11, "Updated", "Booking", b.Code, "Payment status");
        }

        foreach (var b in cancelled)
        {
            Record(DateOnly.FromDateTime(b.ClosedAt!.Value), 14, "Cancelled", "Booking", b.Code, b.CloseReason);
        }

        foreach (var b in voided)
        {
            Record(DateOnly.FromDateTime(b.VoidedAt!.Value), 14, "Voided", "Booking", b.Code, b.VoidReason);
        }

        foreach (var p in db.TravelPackages.OrderBy(p => p.Id).ToList())
        {
            Record(p.LastUpdatedAt ?? bookings[0].BookingDate, 8, "Created", "TravelPackage", p.Code,
                $"{p.PackageName} - {p.Destination}");
        }

        foreach (var x in db.Expenses.OrderBy(x => x.Id).ToList())
        {
            Record(x.ExpenseDate, 16, "Created", "Expense", x.Code, $"{x.Category} - PHP {x.Amount:N0}");
        }

        db.AuditEntries.AddRange(entries);
    }

    private static void SeedOperations(AppDbContext db, DateOnly today)
    {
        var assembly = typeof(DbSeeder).Assembly;
        var resource = assembly.GetManifestResourceNames().First(n => n.EndsWith("seed-data.json"));
        using var stream = assembly.GetManifestResourceStream(resource)!;
        using var doc = JsonDocument.Parse(stream);
        var root = doc.RootElement;
        var bookings = root.GetProperty("bookings");

        // The last month in the fixture is partial. Keep it out of the training period
        // and move the preceding complete months together with their matching expenses.
        var latest = bookings.EnumerateArray().Max(b => Date(b, "booking_date"));
        var offset = (today.Year - latest.Year) * 12 + today.Month - latest.Month;
        DateOnly DemoDate(DateOnly date)
        {
            var shifted = date.AddMonths(offset);
            return shifted > today ? today : shifted;
        }

        foreach (var p in root.GetProperty("travel_packages").EnumerateArray())
        {
            db.TravelPackages.Add(new TravelPackage
            {
                Code = Str(p, "code"),
                PackageName = Str(p, "package_name"),
                Destination = Str(p, "destination"),
                Duration = StrN(p, "duration"),
                BasePrice = Int(p, "base_price"),
                Inclusions = StrN(p, "inclusions"),
                AvailableSlots = Int(p, "available_slots"),
                SoldCount = Int(p, "sold_count"),
                ReservedCount = Int(p, "reserved_count"),
                LastUpdatedAt = DateN(p, "last_updated_at") is { } updated ? DemoDate(updated) : null,
            });
        }

        db.SaveChanges();

        foreach (var b in bookings.EnumerateArray())
        {
            db.Bookings.Add(new Booking
            {
                Code = Str(b, "code"),
                BookingDate = DemoDate(Date(b, "booking_date")),
                PassengerCount = Int(b, "passenger_count"),
                Client = Str(b, "client"),
                TravelPackageId = IntN(b, "travel_package_id"),
                PackageName = Str(b, "package_name"),
                PackageCode = StrN(b, "package_code"),
                EntryType = Str(b, "entry_type"),
                Destination = Str(b, "destination"),
                GrossRevenue = Int(b, "gross_revenue"),
                PaymentStatus = Str(b, "payment_status"),
                BookingStatus = Str(b, "booking_status"),
                StaffAssigned = StrN(b, "staff_assigned"),
                Source = Str(b, "source"),
                Notes = StrN(b, "notes"),
            });
        }

        foreach (var x in root.GetProperty("expenses").EnumerateArray())
        {
            db.Expenses.Add(new Expense
            {
                Code = Str(x, "code"),
                ExpenseDate = DemoDate(Date(x, "expense_date")),
                Category = Str(x, "category"),
                Amount = Int(x, "amount"),
                RelatedPackage = Str(x, "related_package"),
                PaymentStatus = Str(x, "payment_status"),
                Notes = StrN(x, "notes"),
            });
        }
    }

    private static string Str(JsonElement e, string k) => e.GetProperty(k).GetString() ?? "";

    private static string? StrN(JsonElement e, string k) =>
        e.TryGetProperty(k, out var v) && v.ValueKind != JsonValueKind.Null ? v.GetString() : null;

    private static int Int(JsonElement e, string k) => e.GetProperty(k).GetInt32();

    private static int? IntN(JsonElement e, string k) =>
        e.TryGetProperty(k, out var v) && v.ValueKind != JsonValueKind.Null ? v.GetInt32() : null;

    private static DateOnly Date(JsonElement e, string k) => DateOnly.Parse(e.GetProperty(k).GetString()!);

    private static DateOnly? DateN(JsonElement e, string k) =>
        e.TryGetProperty(k, out var v) && v.ValueKind != JsonValueKind.Null && !string.IsNullOrEmpty(v.GetString())
            ? DateOnly.Parse(v.GetString()!)
            : null;
}
