using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ProphetOps.Data;
using ProphetOps.Domain;
using Xunit;

namespace ProphetOps.Api.Tests;

/// The booking's steps, its ways out, and what Staff may not do.
public class BookingOutcomeTests : IDisposable
{
    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private Task<HttpClient> Owner() => AuthenticatedClient.Login(_factory);
    private Task<HttpClient> Staff() => AuthenticatedClient.Login(_factory, "staff@prophetops.local", "staff123");

    private static object Booking(string id, string status = "Pending", int revenue = 24_000, string payment = "Pending",
        string? travelDate = null, int? revision = null, int passengers = 2, string? packageId = "PKG-101") => new
    {
        id, ds = "2026-07-12", y = passengers, client = "Outcome " + id, packageId, package = "Boracay Group Package",
        destination = "Boracay", grossRevenue = revenue, paymentStatus = payment, bookingStatus = status,
        entryType = "Package preset", source = "Package preset", travelDate, revision,
    };

    /// Records a booking, then puts it straight at the step the test starts from. A real step to
    /// Confirmed sells the seats the booking held, so the jump moves them as well.
    private async Task Add(HttpClient client, object booking)
    {
        var body = JsonSerializer.SerializeToNode(booking)!.AsObject();
        var (code, status) = ((string)body["id"]!, (string)body["bookingStatus"]!);
        body["bookingStatus"] = "Pending";
        (await client.PostAsJsonAsync("/api/bookings", body)).EnsureSuccessStatusCode();
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Bookings.Where(b => b.Code == code)
            .ExecuteUpdateAsync(set => set.SetProperty(b => b.BookingStatus, status));
        if (!BookingFlow.IsOnHold(status) && (string?)body["packageId"] is { } package)
        {
            var passengers = (int)body["y"]!;
            await db.TravelPackages.Where(p => p.Code == package).ExecuteUpdateAsync(set => set
                .SetProperty(p => p.ReservedCount, p => p.ReservedCount - passengers)
                .SetProperty(p => p.SoldCount, p => p.SoldCount + passengers));
        }
    }

    private static async Task<JsonElement> Find(HttpClient client, string code) =>
        (await client.GetFromJsonAsync<JsonElement>("/api/bookings")).GetProperty("bookings").EnumerateArray()
        .First(b => b.GetProperty("id").GetString() == code);

    private static async Task<int> Slots(HttpClient client, string code) =>
        (await client.GetFromJsonAsync<JsonElement>("/api/inventory")).EnumerateArray()
        .First(p => p.GetProperty("id").GetString() == code).GetProperty("availableSlots").GetInt32();

    /// A package's seats as (open, sold, on hold).
    private static async Task<(int Open, int Sold, int OnHold)> Seats(HttpClient client, string code)
    {
        var p = (await client.GetFromJsonAsync<JsonElement>("/api/inventory")).EnumerateArray()
            .First(p => p.GetProperty("id").GetString() == code);
        return (p.GetProperty("availableSlots").GetInt32(), p.GetProperty("soldCount").GetInt32(),
            p.GetProperty("reservedCount").GetInt32());
    }

    private static async Task<int> Revenue(HttpClient client) =>
        (await client.GetFromJsonAsync<JsonElement>("/api/dashboard")).GetProperty("revenue").GetInt32();

    private static Task<HttpResponseMessage> Step(HttpClient client, string code, string action, int revision) =>
        client.PostAsJsonAsync("/api/bookings/bulk",
            new { ids = new[] { code }, action, revisions = new Dictionary<string, int> { [code] = revision } });

    [Fact]
    public async Task A_booking_takes_its_steps_one_at_a_time()
    {
        using var staff = await Staff();
        await Add(staff, Booking("BKG-S1", travelDate: "2026-07-13"));

        Assert.Equal(HttpStatusCode.BadRequest, (await Step(staff, "BKG-S1", "confirm", 1)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Step(staff, "BKG-S1", "reserve", 1)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Step(staff, "BKG-S1", "confirm", 2)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Step(staff, "BKG-S1", "reserve", 3)).StatusCode);
        Assert.Equal("Confirmed", (await Find(staff, "BKG-S1")).GetProperty("bookingStatus").GetString());
    }

    [Fact]
    public async Task Only_a_manager_can_take_a_step_back()
    {
        using var staff = await Staff();
        using var owner = await Owner();
        await Add(staff, Booking("BKG-S2", "Reserved"));

        Assert.Equal(HttpStatusCode.BadRequest, (await staff.PutAsJsonAsync("/api/bookings/BKG-S2", Booking("BKG-S2", "Pending", revision: 1))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync("/api/bookings/BKG-S2", Booking("BKG-S2", "Pending", revision: 1))).StatusCode);
    }

    [Fact]
    public async Task A_trip_is_completed_only_once_its_travel_date_has_come()
    {
        using var owner = await Owner();
        await Add(owner, Booking("BKG-T1", "Confirmed", passengers: 1));
        await Add(owner, Booking("BKG-T2", "Confirmed", passengers: 1, travelDate: "2099-01-01"));
        await Add(owner, Booking("BKG-T3", "Confirmed", passengers: 1, payment: "Paid", travelDate: "2026-07-12"));

        Assert.Equal(HttpStatusCode.BadRequest, (await Step(owner, "BKG-T1", "complete", 1)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Step(owner, "BKG-T2", "complete", 1)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Step(owner, "BKG-T3", "complete", 1)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await owner.PostAsJsonAsync("/api/bookings/BKG-T3/cancel", new { reason = "Too late", revision = 2 })).StatusCode);
    }

    [Fact]
    public async Task A_trip_is_completed_only_once_it_is_paid_and_stays_paid()
    {
        using var owner = await Owner();
        await Add(owner, Booking("BKG-U1", "Confirmed", passengers: 1, travelDate: "2026-07-12"));

        Assert.Equal(HttpStatusCode.BadRequest, (await Step(owner, "BKG-U1", "complete", 1)).StatusCode);
        (await Step(owner, "BKG-U1", "paid", 1)).EnsureSuccessStatusCode();
        (await Step(owner, "BKG-U1", "complete", 2)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsJsonAsync("/api/bookings/BKG-U1",
            Booking("BKG-U1", "Completed", passengers: 1, travelDate: "2026-07-12", revision: 3))).StatusCode);
    }

    [Theory]
    [InlineData("bookingStatus", "Confirmed", "bookingStatus")]
    [InlineData("ds", "1990-07-12", "ds")]
    public async Task A_new_booking_starts_pending_and_with_a_sensible_year(string field, string value, string named)
    {
        using var staff = await Staff();
        var body = JsonSerializer.SerializeToNode(Booking("BKG-N1"))!.AsObject();
        body[field] = value;

        var refused = await staff.PostAsJsonAsync("/api/bookings", body);

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.True((await refused.Content.ReadFromJsonAsync<JsonElement>()).TryGetProperty(named, out _));
    }

    [Fact]
    public async Task The_same_booking_twice_is_asked_about_before_it_is_saved()
    {
        using var staff = await Staff();
        await Add(staff, Booking("BKG-D1"));
        var again = JsonSerializer.SerializeToNode(Booking("BKG-D2"))!.AsObject();
        again["client"] = "outcome bkg-d1 ";

        var asked = await staff.PostAsJsonAsync("/api/bookings", again);
        Assert.Equal(HttpStatusCode.Conflict, asked.StatusCode);
        Assert.Equal("possible_duplicate", (await asked.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        again["confirmDuplicate"] = true;
        Assert.Equal(HttpStatusCode.OK, (await staff.PostAsJsonAsync("/api/bookings", again)).StatusCode);
    }

    [Fact]
    public async Task Cancelling_gives_back_seats_and_revenue_and_a_manager_can_reopen()
    {
        using var staff = await Staff();
        using var owner = await Owner();
        var slots = await Slots(owner, "PKG-101");
        var revenue = await Revenue(owner);
        await Add(staff, Booking("BKG-C1", "Confirmed"));

        Assert.Equal(HttpStatusCode.BadRequest, (await staff.PostAsJsonAsync("/api/bookings/BKG-C1/cancel", new { reason = " ", revision = 1 })).StatusCode);
        (await staff.PostAsJsonAsync("/api/bookings/BKG-C1/cancel", new { reason = "Bad weather", revision = 1 })).EnsureSuccessStatusCode();

        Assert.Equal(slots, await Slots(owner, "PKG-101"));
        Assert.Equal(revenue, await Revenue(owner));
        var cancelled = await Find(owner, "BKG-C1");
        Assert.Equal("Cancelled", cancelled.GetProperty("bookingStatus").GetString());
        Assert.Equal("Bad weather", cancelled.GetProperty("closeReason").GetString());

        // Closed means closed: no edits, no second cancel, and Staff cannot reopen it.
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsJsonAsync("/api/bookings/BKG-C1", Booking("BKG-C1", revision: 2))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await staff.PostAsJsonAsync("/api/bookings/BKG-C1/cancel", new { reason = "Again", revision = 2 })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PostAsJsonAsync("/api/bookings/BKG-C1/reopen", new { revision = 2 })).StatusCode);

        (await owner.PostAsJsonAsync("/api/bookings/BKG-C1/reopen", new { revision = 2 })).EnsureSuccessStatusCode();
        Assert.Equal("Confirmed", (await Find(owner, "BKG-C1")).GetProperty("bookingStatus").GetString());
        Assert.Equal(slots - 2, await Slots(owner, "PKG-101"));
        Assert.Equal(revenue + 24_000, await Revenue(owner));
    }

    [Fact]
    public async Task Seats_stay_on_hold_until_the_booking_is_confirmed()
    {
        using var owner = await Owner();
        var (open, sold, held) = await Seats(owner, "PKG-101");

        (await owner.PostAsJsonAsync("/api/bookings", Booking("BKG-H1"))).EnsureSuccessStatusCode();
        Assert.Equal((open - 2, sold, held + 2), await Seats(owner, "PKG-101"));
        (await Step(owner, "BKG-H1", "reserve", 1)).EnsureSuccessStatusCode();
        Assert.Equal((open - 2, sold, held + 2), await Seats(owner, "PKG-101"));

        (await Step(owner, "BKG-H1", "confirm", 2)).EnsureSuccessStatusCode();
        Assert.Equal((open - 2, sold + 2, held), await Seats(owner, "PKG-101"));

        // A step back from Confirmed holds the seats again.
        (await owner.PutAsJsonAsync("/api/bookings/BKG-H1", Booking("BKG-H1", "Reserved", revision: 3))).EnsureSuccessStatusCode();
        Assert.Equal((open - 2, sold, held + 2), await Seats(owner, "PKG-101"));
    }

    [Fact]
    public async Task Cancelling_voiding_or_reopening_moves_seats_from_where_they_are()
    {
        using var owner = await Owner();
        var start = await Seats(owner, "PKG-101");
        (await owner.PostAsJsonAsync("/api/bookings", Booking("BKG-H2"))).EnsureSuccessStatusCode();
        (await owner.PostAsJsonAsync("/api/bookings", Booking("BKG-H3"))).EnsureSuccessStatusCode();
        (await Step(owner, "BKG-H3", "reserve", 1)).EnsureSuccessStatusCode();
        (await Step(owner, "BKG-H3", "confirm", 2)).EnsureSuccessStatusCode();
        Assert.Equal((start.Open - 4, start.Sold + 2, start.OnHold + 2), await Seats(owner, "PKG-101"));

        // The Pending booking gives its seats back from hold, the confirmed one from sold.
        (await owner.PostAsJsonAsync("/api/bookings/BKG-H2/cancel", new { reason = "Client cancelled", revision = 1 })).EnsureSuccessStatusCode();
        Assert.Equal((start.Open - 2, start.Sold + 2, start.OnHold), await Seats(owner, "PKG-101"));
        (await owner.PostAsJsonAsync("/api/bookings/BKG-H3/void", new { reason = "Duplicate", revision = 3 })).EnsureSuccessStatusCode();
        Assert.Equal(start, await Seats(owner, "PKG-101"));

        // Reopened, the cancelled booking is Pending again, so its seats go back on hold.
        (await owner.PostAsJsonAsync("/api/bookings/BKG-H2/reopen", new { revision = 2 })).EnsureSuccessStatusCode();
        Assert.Equal((start.Open - 2, start.Sold, start.OnHold + 2), await Seats(owner, "PKG-101"));
    }

    [Fact]
    public async Task Editing_a_package_leaves_its_seats_on_hold_to_the_bookings()
    {
        using var owner = await Owner();
        (await owner.PostAsJsonAsync("/api/bookings", Booking("BKG-H4"))).EnsureSuccessStatusCode();
        var package = (await owner.GetFromJsonAsync<JsonElement>("/api/inventory")).EnumerateArray()
            .First(p => p.GetProperty("id").GetString() == "PKG-101");
        var (open, sold, held) = await Seats(owner, "PKG-101");

        // A page loaded before the change may still send the old typed number; it changes nothing.
        var edit = await owner.PutAsJsonAsync("/api/inventory/PKG-101", new
        {
            id = "PKG-101",
            packageName = package.GetProperty("packageName").GetString(),
            destination = package.GetProperty("destination").GetString(),
            duration = package.GetProperty("duration").GetString(),
            basePrice = package.GetProperty("basePrice").GetInt32(),
            inclusions = package.GetProperty("inclusions").GetString(),
            availableSlots = open + 5,
            soldCount = sold,
            reservedCount = 0,
            revision = package.GetProperty("revision").GetInt32(),
        });
        edit.EnsureSuccessStatusCode();
        Assert.Equal((open + 5, sold, held), await Seats(owner, "PKG-101"));
    }

    [Fact]
    public async Task Voiding_and_restoring_a_cancelled_booking_moves_no_seats()
    {
        using var owner = await Owner();
        var slots = await Slots(owner, "PKG-101");
        await Add(owner, Booking("BKG-C2"));
        (await owner.PostAsJsonAsync("/api/bookings/BKG-C2/cancel", new { reason = "Client cancelled", revision = 1 })).EnsureSuccessStatusCode();
        (await owner.PostAsJsonAsync("/api/bookings/BKG-C2/void", new { reason = "Duplicate", revision = 2 })).EnsureSuccessStatusCode();
        Assert.Equal(slots, await Slots(owner, "PKG-101"));
        (await owner.PostAsJsonAsync("/api/bookings/BKG-C2/restore", new { revision = 3 })).EnsureSuccessStatusCode();
        Assert.Equal(slots, await Slots(owner, "PKG-101"));
    }

    [Fact]
    public async Task Rebooking_links_a_new_booking_and_counts_only_that_one()
    {
        using var staff = await Staff();
        using var owner = await Owner();
        var slots = await Slots(owner, "PKG-101");
        var revenue = await Revenue(owner);
        await Add(staff, Booking("BKG-R1", "Confirmed", payment: "Paid"));

        Assert.Equal(HttpStatusCode.BadRequest, (await staff.PostAsJsonAsync("/api/bookings/BKG-R1/rebook",
            new { newId = "BKG-R2", reason = "Typhoon", travelDate = "2020-01-01", packageId = "PKG-101", revision = 1 })).StatusCode);
        (await staff.PostAsJsonAsync("/api/bookings/BKG-R1/rebook",
            new { newId = "BKG-R2", reason = "Typhoon", travelDate = "2099-01-01", packageId = "PKG-101", revision = 1 })).EnsureSuccessStatusCode();

        var old = await Find(owner, "BKG-R1");
        var next = await Find(owner, "BKG-R2");
        Assert.Equal("Rebooked", old.GetProperty("bookingStatus").GetString());
        Assert.Equal("BKG-R2", old.GetProperty("rebookedTo").GetString());
        Assert.Equal("BKG-R1", next.GetProperty("rebookedFrom").GetString());
        Assert.Equal("Confirmed", next.GetProperty("bookingStatus").GetString());
        Assert.Equal("Paid", next.GetProperty("paymentStatus").GetString());
        Assert.Equal("2099-01-01", next.GetProperty("travelDate").GetString());
        Assert.Equal(slots - 2, await Slots(owner, "PKG-101"));
        Assert.Equal(revenue + 24_000, await Revenue(owner));

        // The two can never both count.
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync("/api/bookings/BKG-R1/reopen", new { revision = 2 })).StatusCode);
        (await owner.PostAsJsonAsync("/api/bookings/BKG-R2/void", new { reason = "Undone", revision = 1 })).EnsureSuccessStatusCode();
        (await owner.PostAsJsonAsync("/api/bookings/BKG-R1/reopen", new { revision = 2 })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync("/api/bookings/BKG-R2/restore", new { revision = 2 })).StatusCode);
        Assert.Equal(slots - 2, await Slots(owner, "PKG-101"));
    }

    private static async Task Rebook(HttpClient client, string code, string next, int revision = 1)
    {
        (await client.PostAsJsonAsync($"/api/bookings/{code}/rebook",
            new { newId = next, reason = "Change of plans", travelDate = "2099-01-01", packageId = "PKG-101", revision }))
            .EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Reopening_the_original_cannot_count_a_trip_twice_after_two_rebookings()
    {
        using var owner = await Owner();
        var revenue = await Revenue(owner);
        var seats = await Seats(owner, "PKG-101");
        await Add(owner, Booking("BKG-A", "Confirmed", payment: "Paid"));
        await Rebook(owner, "BKG-A", "BKG-B");
        await Rebook(owner, "BKG-B", "BKG-C");

        var refused = await owner.PostAsJsonAsync("/api/bookings/BKG-A/reopen", new { revision = 2 });
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Contains("BKG-C", await refused.Content.ReadAsStringAsync());
        Assert.Equal((seats.Open - 2, seats.Sold + 2, seats.OnHold), await Seats(owner, "PKG-101"));
        Assert.Equal(revenue + 24_000, await Revenue(owner));
    }

    [Theory]
    [InlineData("cancel", "reopen")]
    [InlineData("void", "restore")]
    public async Task A_superseded_replacement_cannot_return_even_after_the_original_is_rebooked_again(string close, string undo)
    {
        using var owner = await Owner();
        var revenue = await Revenue(owner);
        var seats = await Seats(owner, "PKG-101");
        await Add(owner, Booking("BKG-A"));
        await Rebook(owner, "BKG-A", "BKG-B");
        await Rebook(owner, "BKG-B", "BKG-C");
        (await owner.PostAsJsonAsync($"/api/bookings/BKG-C/{close}", new { reason = "Undo", revision = 1 })).EnsureSuccessStatusCode();
        (await owner.PostAsJsonAsync("/api/bookings/BKG-A/reopen", new { revision = 2 })).EnsureSuccessStatusCode();

        var url = $"/api/bookings/BKG-C/{undo}";
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(url, new { revision = 2 })).StatusCode);
        await Rebook(owner, "BKG-A", "BKG-D", revision: 3);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(url, new { revision = 2 })).StatusCode);
        Assert.Equal((seats.Open - 2, seats.Sold, seats.OnHold + 2), await Seats(owner, "PKG-101"));
        Assert.Equal(revenue + 24_000, await Revenue(owner));

        (await owner.PostAsJsonAsync("/api/bookings/BKG-D/cancel", new { reason = "Cancelled", revision = 1 })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(url, new { revision = 2 })).StatusCode);
        Assert.Equal(seats, await Seats(owner, "PKG-101"));
        Assert.Equal(revenue, await Revenue(owner));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("BKG-MISSING")]
    [InlineData("BKG-A")]
    public async Task Broken_rebooking_links_do_not_release_the_original_for_reopening(string? link)
    {
        using var owner = await Owner();
        await Add(owner, Booking("BKG-A"));
        await Rebook(owner, "BKG-A", "BKG-B");
        await Rebook(owner, "BKG-B", "BKG-C");
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Bookings.Where(b => b.Code == "BKG-B")
            .ExecuteUpdateAsync(set => set.SetProperty(b => b.RebookedTo, link));

        var response = await owner.PostAsJsonAsync("/api/bookings/BKG-A/reopen", new { revision = 2 });
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.True((await Find(owner, "BKG-A")).GetProperty("closed").GetBoolean());
    }

    [Fact]
    public async Task Rebooking_onto_another_package_takes_its_price_and_seats()
    {
        using var owner = await Owner();
        var packages = (await owner.GetFromJsonAsync<JsonElement>("/api/inventory")).EnumerateArray().ToList();
        var target = packages.First(p => p.GetProperty("id").GetString() != "PKG-101" && p.GetProperty("availableSlots").GetInt32() >= 2);
        var code = target.GetProperty("id").GetString()!;
        var slots = target.GetProperty("availableSlots").GetInt32();
        var from = await Slots(owner, "PKG-101");
        await Add(owner, Booking("BKG-R3", "Confirmed", revenue: 100, payment: "Paid"));

        (await owner.PostAsJsonAsync("/api/bookings/BKG-R3/rebook",
            new { newId = "BKG-R4", reason = "Client asked", travelDate = "2099-01-01", packageId = code, revision = 1 })).EnsureSuccessStatusCode();

        var next = await Find(owner, "BKG-R4");
        Assert.Equal(2 * target.GetProperty("basePrice").GetInt32(), next.GetProperty("grossRevenue").GetInt32());
        Assert.Equal("Partially Paid", next.GetProperty("paymentStatus").GetString());
        Assert.Equal(slots - 2, await Slots(owner, code));
        Assert.Equal(from, await Slots(owner, "PKG-101"));
    }

    [Fact]
    public async Task A_rebooking_that_does_not_fit_changes_nothing()
    {
        using var owner = await Owner();
        var packages = (await owner.GetFromJsonAsync<JsonElement>("/api/inventory")).EnumerateArray().ToList();
        var small = packages.OrderBy(p => p.GetProperty("availableSlots").GetInt32()).First();
        var big = packages.OrderBy(p => p.GetProperty("availableSlots").GetInt32()).Last();
        var passengers = small.GetProperty("availableSlots").GetInt32() + 1;
        var bigCode = big.GetProperty("id").GetString()!;
        await Add(owner, Booking("BKG-R5", passengers: passengers, packageId: bigCode));
        var slots = await Slots(owner, bigCode);

        var refused = await owner.PostAsJsonAsync("/api/bookings/BKG-R5/rebook",
            new { newId = "BKG-R6", reason = "Move", travelDate = "2099-01-01", packageId = small.GetProperty("id").GetString(), revision = 1 });

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal("Pending", (await Find(owner, "BKG-R5")).GetProperty("bookingStatus").GetString());
        Assert.Equal(slots, await Slots(owner, bigCode));
    }

    [Fact]
    public async Task Only_a_manager_refunds_and_only_a_cancelled_booking_that_was_paid()
    {
        using var staff = await Staff();
        using var owner = await Owner();
        await Add(owner, Booking("BKG-F1", "Confirmed", payment: "Paid"));
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync("/api/bookings/BKG-F1/refund", new { paymentStatus = "Refunded", revision = 1 })).StatusCode);
        (await owner.PostAsJsonAsync("/api/bookings/BKG-F1/cancel", new { reason = "Client cancelled", revision = 1 })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PostAsJsonAsync("/api/bookings/BKG-F1/refund", new { paymentStatus = "Refunded", revision = 2 })).StatusCode);
        (await owner.PostAsJsonAsync("/api/bookings/BKG-F1/refund", new { paymentStatus = "Refunded", revision = 2 })).EnsureSuccessStatusCode();
        Assert.Equal("Refunded", (await Find(owner, "BKG-F1")).GetProperty("paymentStatus").GetString());

        (await owner.PostAsJsonAsync("/api/bookings/BKG-F1/reopen", new { revision = 3 })).EnsureSuccessStatusCode();
        Assert.Equal("Pending", (await Find(owner, "BKG-F1")).GetProperty("paymentStatus").GetString());
    }

    [Fact]
    public async Task Staff_cannot_change_what_was_agreed_once_a_booking_is_confirmed()
    {
        using var staff = await Staff();
        using var owner = await Owner();
        await Add(staff, Booking("BKG-P1", "Reserved"));

        (await staff.PutAsJsonAsync("/api/bookings/BKG-P1", Booking("BKG-P1", "Confirmed", 25_000, revision: 1))).EnsureSuccessStatusCode();
        foreach (var change in new[]
        {
            Booking("BKG-P1", "Confirmed", 1_000, revision: 2),
            Booking("BKG-P1", "Confirmed", 25_000, revision: 2, passengers: 3),
            Booking("BKG-P1", "Confirmed", 25_000, revision: 2, packageId: "PKG-102"),
        })
            Assert.Equal(HttpStatusCode.Forbidden, (await staff.PutAsJsonAsync("/api/bookings/BKG-P1", change)).StatusCode);

        (await staff.PutAsJsonAsync("/api/bookings/BKG-P1", Booking("BKG-P1", "Confirmed", 25_000, "Paid", revision: 2))).EnsureSuccessStatusCode();
        (await owner.PutAsJsonAsync("/api/bookings/BKG-P1", Booking("BKG-P1", "Confirmed", 26_000, "Paid", revision: 3))).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Staff_cannot_void_restore_or_change_packages()
    {
        using var staff = await Staff();
        await Add(staff, Booking("BKG-V1"));

        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PostAsJsonAsync("/api/bookings/BKG-V1/void", new { reason = "Mine", revision = 1 })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PostAsJsonAsync("/api/bookings/BKG-V1/restore", new { revision = 1 })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PostAsJsonAsync("/api/inventory", new { id = "PKG-STAFF" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PutAsJsonAsync("/api/inventory/PKG-101", new { id = "PKG-101", basePrice = 1 })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.DeleteAsync("/api/inventory/PKG-101/image")).StatusCode);
    }

    [Fact]
    public async Task An_imported_cancelled_booking_stays_cancelled_and_uncounted()
    {
        using var owner = await Owner();
        var revenue = await Revenue(owner);
        const string csv = """
            code,date,client,package,destination,passengers,revenue,payment,status,close_reason
            IMP-X1,2026-07-01,Imported Client,Old trip,Cebu,2,30000,Refunded,Cancelled,Typhoon
            IMP-X2,2026-07-01,Imported Client,Old trip,Cebu,2,30000,Refunded,Confirmed,
            """;
        using var form = new MultipartFormDataContent { { new StringContent("true"), "confirm" } };
        var file = new StringContent(csv);
        file.Headers.ContentType = new("text/csv");
        form.Add(file, "file", "old.csv");

        var result = await owner.PostAsync("/api/import/bookings/commit", form);
        result.EnsureSuccessStatusCode();
        Assert.Equal(1, (await result.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("imported").GetInt32());

        var booking = await Find(owner, "IMP-X1");
        Assert.True(booking.GetProperty("closed").GetBoolean());
        Assert.Equal("Typhoon", booking.GetProperty("closeReason").GetString());
        Assert.Equal(revenue, await Revenue(owner));
    }
}
