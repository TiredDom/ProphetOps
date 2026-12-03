using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using ProphetOps.Data;
using ProphetOps.Domain;

namespace ProphetOps.Api;

/// Set for a request made in the demo view, whose data then comes from a temporary copy.
public sealed class DemoDatabase
{
    public DbContextOptions<AppDbContext>? Options { get; set; }
}

/// The demo view shows the whole app as a good or a slow season. A browser asks for it with a
/// cookie. Reads are answered from a copy of the records held in memory, and nothing can be saved
/// while it is on, so the real records are never changed and never mixed with the demo's.
public sealed class DemoViewMiddleware
{
    public const string CookieName = "prophetops-demo";

    // Signing in and out, accounts and the business date stay real.
    private static readonly string[] AlwaysReal = ["/api/auth", "/api/app"];

    private readonly RequestDelegate _next;
    private readonly DemoDatabases _databases;

    public DemoViewMiddleware(RequestDelegate next, DemoDatabases databases)
    {
        _next = next;
        _databases = databases;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        var season = context.Request.Cookies[CookieName];
        // The demo's chart draws the actual forecast beside its own, so it can still ask for that one.
        var comparing = context.Request.Path == "/api/forecast" && context.Request.Query.ContainsKey("actual");
        if (!DemoSeason.IsSeason(season) || comparing || !Applies(context))
        {
            await _next(context);
            return;
        }

        var path = context.Request.Path;
        var reading = HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method)
            || path.StartsWithSegments("/api/forecast");
        if (!reading)
        {
            context.Response.StatusCode = StatusCodes.Status400BadRequest;
            await context.Response.WriteAsJsonAsync(new
            {
                code = "demo-view",
                message = "This is the demo view, so nothing is saved. Switch back to Actual to make changes.",
            });
            return;
        }

        if (path.StartsWithSegments("/api/users"))
        {
            await _next(context);
            return;
        }

        var services = context.RequestServices;
        var options = await _databases.ForAsync(season!, services.GetRequiredService<AppDbContext>(), context.RequestAborted);
        await using var scope = services.GetRequiredService<IServiceScopeFactory>().CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<DemoDatabase>().Options = options;
        context.RequestServices = scope.ServiceProvider;
        // A downloaded file leaves the banner behind, so its name says what it is.
        context.Response.OnStarting(() =>
        {
            var disposition = context.Response.Headers.ContentDisposition.ToString();
            if (disposition.Length > 0)
                context.Response.Headers.ContentDisposition = Regex.Replace(disposition, @"filename(?:=|\*=UTF-8'')""?", "$0demo-");
            return Task.CompletedTask;
        });
        try
        {
            await _next(context);
        }
        finally
        {
            context.RequestServices = services;
        }
    }

    private static bool Applies(HttpContext context)
    {
        var path = context.Request.Path;
        return path.StartsWithSegments("/api")
            && !AlwaysReal.Any(real => path.StartsWithSegments(real))
            && Roles.CanAccess(context.User.FindFirst(ClaimTypes.Role)?.Value, "Dashboard");
    }
}

/// Keeps one copy per season, made again whenever the day or the recorded history changes.
public sealed class DemoDatabases : IDisposable
{
    private sealed record Copy(string Stamp, DbContextOptions<AppDbContext> Options, SqliteConnection KeepAlive);

    private readonly IBusinessClock _clock;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly Dictionary<string, Copy> _current = [];
    // The copy before the current one stays up for requests still reading it.
    private readonly Dictionary<string, Copy> _previous = [];

    public DemoDatabases(IBusinessClock clock) => _clock = clock;

    public async Task<DbContextOptions<AppDbContext>> ForAsync(string season, AppDbContext real, CancellationToken cancellationToken)
    {
        var today = _clock.Today;
        var lastChange = await real.AuditEntries.MaxAsync(a => (int?)a.Id, cancellationToken) ?? 0;
        var stamp = $"{today:yyyy-MM-dd}|{lastChange}";

        await _gate.WaitAsync(cancellationToken);
        try
        {
            if (_current.TryGetValue(season, out var held) && held.Stamp == stamp) return held.Options;

            var copy = await MakeAsync(season, stamp, today, real, cancellationToken);
            if (_previous.Remove(season, out var old)) old.KeepAlive.Dispose();
            if (held is not null) _previous[season] = held;
            _current[season] = copy;
            return copy.Options;
        }
        finally
        {
            _gate.Release();
        }
    }

    private static async Task<Copy> MakeAsync(string season, string stamp, DateOnly today, AppDbContext real, CancellationToken cancellationToken)
    {
        var packages = await real.TravelPackages.AsNoTracking().ToListAsync(cancellationToken);
        var bookings = await real.Bookings.AsNoTracking().ToListAsync(cancellationToken);
        var expenses = await real.Expenses.AsNoTracking().ToListAsync(cancellationToken);
        var history = await real.AuditEntries.AsNoTracking().ToListAsync(cancellationToken);
        var alerts = await real.SlotAlerts.AsNoTracking().ToListAsync(cancellationToken);
        var users = await real.Users.AsNoTracking().ToListAsync(cancellationToken);
        // Names and roles only: the copy never holds anything that signs someone in.
        foreach (var user in users)
        {
            user.PasswordHash = "";
            user.SecurityStamp = Guid.Empty;
        }

        DemoSeason.Apply(season, today, bookings, packages, expenses);

        var connection = new SqliteConnection($"Data Source=demo-{season}-{Guid.NewGuid():N};Mode=Memory;Cache=Shared");
        try
        {
            await connection.OpenAsync(cancellationToken);
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(connection.ConnectionString).Options;
            await using var demo = new AppDbContext(options);
            await demo.Database.EnsureCreatedAsync(cancellationToken);
            demo.AddRange(packages);
            demo.AddRange(bookings);
            demo.AddRange(expenses);
            demo.AddRange(history);
            demo.AddRange(alerts);
            demo.AddRange(users);
            await demo.SaveChangesAsync(cancellationToken);
            return new Copy(stamp, options, connection);
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }

    public void Dispose()
    {
        foreach (var copy in _current.Values.Concat(_previous.Values)) copy.KeepAlive.Dispose();
        _gate.Dispose();
    }
}
