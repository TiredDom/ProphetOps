using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace ProphetOps.Api.Tests;

/// What makes a package Low or Critical, and who may change it.
public class SlotAlertsTests : IDisposable
{
    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private static async Task AssertStatuses(HttpClient client, int low, int critical)
    {
        var packages = (await client.GetFromJsonAsync<JsonElement>("/api/inventory")).EnumerateArray().ToList();
        Assert.NotEmpty(packages);
        Assert.All(packages, p =>
        {
            var open = p.GetProperty("availableSlots").GetInt32();
            Assert.Equal(open <= critical ? "Critical" : open <= low ? "Low" : "Normal", p.GetProperty("status").GetString());
        });
    }

    [Fact]
    public async Task Every_status_follows_the_numbers_a_manager_sets()
    {
        using var owner = await AuthenticatedClient.Login(_factory);
        await AssertStatuses(owner, 12, 5);

        (await owner.PutAsJsonAsync("/api/slot-alerts", new { low = 20, critical = 9 })).EnsureSuccessStatusCode();

        await AssertStatuses(owner, 20, 9);
        var saved = await owner.GetFromJsonAsync<JsonElement>("/api/slot-alerts");
        Assert.Equal((20, 9), (saved.GetProperty("low").GetInt32(), saved.GetProperty("critical").GetInt32()));
    }

    [Theory]
    [InlineData(5, 5)]
    [InlineData(5, 8)]
    [InlineData(12, -1)]
    [InlineData(1000, 5)]
    public async Task Numbers_that_make_no_sense_are_refused(int low, int critical)
    {
        using var owner = await AuthenticatedClient.Login(_factory);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsJsonAsync("/api/slot-alerts", new { low, critical })).StatusCode);
        await AssertStatuses(owner, 12, 5);
    }

    [Fact]
    public async Task Staff_can_read_the_numbers_but_not_change_them()
    {
        using var staff = await AuthenticatedClient.Login(_factory, "staff@prophetops.local", "staff123");
        Assert.Equal(HttpStatusCode.OK, (await staff.GetAsync("/api/slot-alerts")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PutAsJsonAsync("/api/slot-alerts", new { low = 20, critical = 9 })).StatusCode);
    }
}
