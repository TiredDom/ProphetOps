using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using ProphetOps.Data;
using ProphetOps.Domain;
using ProphetOps.Forecasting;
using Xunit;

namespace ProphetOps.Api.Tests;

/// The demo view answers reads from a temporary copy of the records, rewritten as a good or a slow
/// season, and refuses to save anything.
public class DemoViewTests
{
    private static readonly DateOnly Today = new(2026, 12, 3);

    private static (List<Booking> Bookings, List<TravelPackage> Packages, List<Expense> Expenses) Records()
    {
        var bookings = new List<Booking>();
        for (var month = new DateOnly(2024, 1, 1); month <= new DateOnly(2026, 12, 1); month = month.AddMonths(1))
            for (var i = 0; i < 4; i++)
                bookings.Add(new Booking
                {
                    Id = bookings.Count + 1,
                    Code = $"B-{bookings.Count + 1}",
                    BookingDate = month.AddDays(month == new DateOnly(2026, 12, 1) ? i % 3 : i * 6),
                    PassengerCount = 5,
                    Client = $"Client {i}",
                    PackageName = "Package",
                    Destination = "Cebu",
                    GrossRevenue = 100_000 + i * 10_000,
                    PaymentStatus = i == 0 ? "Pending" : "Paid",
                    BookingStatus = "Confirmed",
                });
        return (bookings, [new TravelPackage { Id = 1, Code = "P", AvailableSlots = 20, SoldCount = 30 }],
            [new Expense { Id = 1, Code = "E", ExpenseDate = new DateOnly(2026, 11, 5), Category = "Tour operations", Amount = 200_000 }]);
    }

    private static long Revenue(IEnumerable<Booking> bookings, int year, int month) =>
        bookings.Where(b => b.BookingDate.Year == year && b.BookingDate.Month == month).Sum(b => (long)b.GrossRevenue);

    [Theory]
    [InlineData(DemoSeason.Good)]
    [InlineData(DemoSeason.Slow)]
    public void A_season_has_its_own_history_and_the_forecast_follows_it(string season)
    {
        var (bookings, packages, expenses) = Records();

        DemoSeason.Apply(season, Today, bookings, packages, expenses);

        // January 2024 to November 2026, the months the forecast learns from.
        var series = Enumerable.Range(0, 35).Select(i => new DateOnly(2024, 1, 1).AddMonths(i))
            .Select(m => (double)Revenue(bookings, m.Year, m.Month)).ToList();
        var forecast = HoltWintersForecaster.Forecast(series, 12, 6).Forecast!.Select(f => f.Value).ToList();

        var good = season == DemoSeason.Good;
        Assert.Equal(good, series[^1] > series[0]);
        Assert.Equal(good, forecast[^1] > forecast[0]);
        Assert.Equal(good, forecast[^1] > series[^1]);
        Assert.All(forecast, value => Assert.True(value > 0));
        Assert.All(bookings, b => Assert.True(b.BookingDate <= Today));
        Assert.Equal(bookings.Count, bookings.Select(b => b.Code).Distinct().Count());
        Assert.Equal(season == DemoSeason.Good, packages[0].AvailableSlots < 20);
        Assert.Equal(season == DemoSeason.Good, expenses[0].Amount > 200_000);
    }

    [Fact]
    public async Task Reads_change_with_the_view_and_the_real_records_do_not()
    {
        using var factory = new ApiFactory();
        string month;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var today = scope.ServiceProvider.GetRequiredService<IBusinessClock>().Today;
            month = new DateOnly(today.Year, today.Month, 1).AddMonths(-1).ToString("yyyy-MM");
            for (var i = 0; i < 6; i++)
                db.Bookings.Add(new Booking
                {
                    Code = $"SEASON-{i}", BookingDate = new DateOnly(today.Year, today.Month, 1).AddMonths(-1).AddDays(i * 4),
                    PassengerCount = 4, Client = $"Season client {i}", PackageName = "Season package", Destination = "Cebu",
                    GrossRevenue = 90_000, PaymentStatus = "Paid", BookingStatus = "Confirmed",
                });
            db.SaveChanges();
        }
        using var client = await AuthenticatedClient.Login(factory);

        var actual = await Bookings(client, null, month);
        var good = await Bookings(client, DemoSeason.Good, month);
        var slow = await Bookings(client, DemoSeason.Slow, month);

        Assert.True(good > actual, $"good {good}, actual {actual}");
        Assert.True(slow < actual, $"slow {slow}, actual {actual}");
        Assert.Equal(actual, await Bookings(client, null, month));

        var real = await Text(client, "/api/forecast", null);
        Assert.Equal(real, await Text(client, "/api/forecast?actual=1", DemoSeason.Good));
        Assert.NotEqual(real, await Text(client, "/api/forecast", DemoSeason.Good));
        foreach (var path in new[] { "dashboard", "forecast", "inventory", "expenses", "reports", "activity", "users", "export/bookings.csv" })
        {
            using var response = await Send(client, HttpMethod.Get, $"/api/{path}", DemoSeason.Good);
            Assert.True(response.IsSuccessStatusCode, $"{path}: {response.StatusCode}");
            if (path.StartsWith("export"))
                Assert.StartsWith("demo-", response.Content.Headers.ContentDisposition!.FileName!.Trim('"'));
        }
    }

    [Fact]
    public async Task Nothing_is_saved_in_the_demo_view()
    {
        using var factory = new ApiFactory();
        using var client = await AuthenticatedClient.Login(factory);
        var before = await Bookings(client, null);

        using var response = await Send(client, HttpMethod.Post, "/api/bookings", DemoSeason.Good, new { client = "Not saved" });
        var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("demo-view", body.GetProperty("code").GetString());
        Assert.Equal(before, await Bookings(client, null));
    }

    [Fact]
    public async Task The_demo_view_does_not_open_anything_to_someone_signed_out()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient();

        using var response = await Send(client, HttpMethod.Get, "/api/bookings", DemoSeason.Good);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private static async Task<string> Text(HttpClient client, string path, string? season)
    {
        using var response = await Send(client, HttpMethod.Get, path, season);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadAsStringAsync();
    }

    private static async Task<int> Bookings(HttpClient client, string? season, string month = "")
    {
        using var response = await Send(client, HttpMethod.Get, "/api/bookings", season);
        response.EnsureSuccessStatusCode();
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("bookings").EnumerateArray()
            .Count(b => b.GetProperty("ds").GetString()!.StartsWith(month));
    }

    private static Task<HttpResponseMessage> Send(HttpClient client, HttpMethod method, string path, string? season, object? body = null)
    {
        var request = new HttpRequestMessage(method, path);
        if (season is not null) request.Headers.Add("Cookie", $"{DemoViewMiddleware.CookieName}={season}");
        if (body is not null) request.Content = JsonContent.Create(body);
        return client.SendAsync(request);
    }
}
