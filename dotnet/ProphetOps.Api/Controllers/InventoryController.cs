using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ProphetOps.Data;
using ProphetOps.Domain;

namespace ProphetOps.Api.Controllers;

[ApiController]
[Route("api/inventory")]
[Authorize(Policy = "Package Catalog")]
[ServiceFilter(typeof(MutationTransaction))]
public class InventoryController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IObjectStorage _objects;
    private readonly IBusinessClock _clock;
    private readonly MutationTransaction _transaction;
    private readonly IServiceScopeFactory _scopes;

    public InventoryController(
        AppDbContext db,
        IObjectStorage objects,
        IBusinessClock clock,
        MutationTransaction transaction,
        IServiceScopeFactory scopes)
    {
        _db = db;
        _objects = objects;
        _clock = clock;
        _transaction = transaction;
        _scopes = scopes;
    }

    [HttpGet]
    public IActionResult Index()
    {
        var packages = _db.TravelPackages
            .OrderBy(p => p.Code)
            .ToList()
            .Select(Dto);

        return Ok(packages);
    }

    [HttpPost]
    [Authorize(Policy = Roles.ManageRecords)]
    public IActionResult Store([FromBody] PackageRequest request)
    {
        var errors = Validate(request);
        if (errors.Count > 0) return BadRequest(errors);
        if (_db.TravelPackages.Any(p => p.Code == request.Id))
            return Conflict(new { code = "duplicate_code", message = "Package code already exists. Check the saved package before trying again." });

        var package = new TravelPackage();
        Apply(package, request);
        _db.TravelPackages.Add(package);
        AuditLog.Record(_db, User, AuditLog.Created, "TravelPackage", package.Code,
            $"{package.PackageName}, {package.AvailableSlots:N0} slots, P{package.BasePrice:N0}");
        _db.SaveChanges();

        return Ok(Dto(package));
    }

    [HttpPut("{code}")]
    [Authorize(Policy = Roles.ManageRecords)]
    public IActionResult Update(string code, [FromBody] PackageRequest request)
    {
        var package = _db.TravelPackages.SingleOrDefault(p => p.Code == code);
        if (package is null) return NotFound();
        if (request.Revision != package.Revision) return MutationTransaction.Stale();
        if (request.Id != code) return BadRequest(new { id = "Package code cannot be changed." });

        var errors = Validate(request);
        if (errors.Count > 0) return BadRequest(errors);

        var before = (package.PackageName, package.Destination, package.Duration, package.BasePrice,
            package.Inclusions, package.AvailableSlots, package.SoldCount, package.ReservedCount, package.Status);
        Apply(package, request);
        var changed = AuditLog.Difference(
            ("Name", before.PackageName, package.PackageName),
            ("Destination", before.Destination, package.Destination),
            ("Duration", before.Duration, package.Duration),
            ("Price", before.BasePrice, package.BasePrice),
            ("Inclusions", before.Inclusions, package.Inclusions),
            ("Available", before.AvailableSlots, package.AvailableSlots),
            ("Sold", before.SoldCount, package.SoldCount),
            ("Reserved", before.ReservedCount, package.ReservedCount),
            ("Status", before.Status, package.Status));
        if (changed is not null)
            AuditLog.Record(_db, User, AuditLog.Updated, "TravelPackage", package.Code, changed);
        _db.SaveChanges();

        return Ok(Dto(package));
    }

    [HttpGet("{code}/image")]
    public async Task<IActionResult> GetImage(string code, CancellationToken cancellationToken)
    {
        var package = _db.TravelPackages.SingleOrDefault(p => p.Code == code);
        if (package?.ImagePath is null) return NotFound();

        var stored = package.ImagePath;
        var contentType = ImageUpload.ContentTypeFor(Path.GetFileName(stored));
        if (contentType is null) return NotFound();

        var storedObject = await _objects.OpenReadAsync(stored, cancellationToken);
        if (storedObject is null) return NotFound();

        return File(storedObject.Content, contentType);
    }

    [HttpPost("{code}/image")]
    [Authorize(Policy = Roles.ManageRecords)]
    [RequestSizeLimit(ImageUpload.MaxBytes)]
    public async Task<IActionResult> UploadImage(string code, IFormFile? file, [FromForm] int? revision)
    {
        var package = _db.TravelPackages.SingleOrDefault(p => p.Code == code);
        if (package is null) return NotFound();

        if (file is null || file.Length == 0)
            return BadRequest(new Dictionary<string, string> { ["image"] = "Choose an image to upload." });

        if (file.Length > ImageUpload.MaxBytes)
            return BadRequest(new Dictionary<string, string> { ["image"] = "Image must be 4 MB or smaller." });
        if (revision != package.Revision) return MutationTransaction.Stale();

        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer);

        var extension = ImageUpload.SniffExtension(buffer);
        if (extension is null)
            return BadRequest(new Dictionary<string, string> { ["image"] = "Upload a JPEG, PNG, or WebP image." });

        var stored = ImageUpload.NewObjectKey(extension);
        buffer.Position = 0;
        try
        {
            await _objects.PutAsync(stored, buffer, ImageUpload.ContentTypeFor(stored)!, HttpContext.RequestAborted);
        }
        catch (ObjectStorageUnavailable)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Image storage is temporarily unavailable." });
        }
        _transaction.AfterRollback(cancellationToken => RecordUploadRollbackCleanup(stored, cancellationToken));

        var previous = package.ImagePath;
        EnqueueCleanup(previous, ObjectCleanupReasons.PackageImageReplaced);
        package.ImagePath = stored;
        package.LastUpdatedAt = _clock.Today;
        AuditLog.Record(_db, User, AuditLog.Updated, "TravelPackage", package.Code,
            previous is null ? "Photo uploaded" : "Photo replaced");
        _db.SaveChanges();

        return Ok(Dto(package));
    }

    [HttpDelete("{code}/image")]
    [Authorize(Policy = Roles.ManageRecords)]
    public IActionResult DeleteImage(string code, [FromBody] RevisionRequest request)
    {
        var package = _db.TravelPackages.SingleOrDefault(p => p.Code == code);
        if (package is null) return NotFound();
        if (request.Revision != package.Revision) return MutationTransaction.Stale();

        var previous = package.ImagePath;
        EnqueueCleanup(previous, ObjectCleanupReasons.PackageImageDeleted);
        package.ImagePath = null;
        package.LastUpdatedAt = _clock.Today;
        if (previous is not null)
            AuditLog.Record(_db, User, AuditLog.Updated, "TravelPackage", package.Code, "Photo removed");
        _db.SaveChanges();

        return Ok(Dto(package));
    }

    private void EnqueueCleanup(string? storedName, string reason)
    {
        if (string.IsNullOrWhiteSpace(storedName)) return;
        _db.ObjectCleanupEntries.Add(ObjectCleanupEntry.Create(storedName, DateTimeOffset.UtcNow.AddHours(1), reason));
    }

    private async Task RecordUploadRollbackCleanup(string storedName, CancellationToken cancellationToken)
    {
        await using var scope = _scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.ObjectCleanupEntries.Add(ObjectCleanupEntry.Create(
            storedName,
            DateTimeOffset.UtcNow,
            ObjectCleanupReasons.PackageImageUploadRolledBack));
        await db.SaveChangesAsync(CancellationToken.None);
    }

    private void Apply(TravelPackage package, PackageRequest request)
    {
        package.Code = request.Id ?? package.Code;
        package.PackageName = request.PackageName ?? "";
        package.Destination = request.Destination ?? "";
        package.Duration = request.Duration;
        package.BasePrice = request.BasePrice;
        package.Inclusions = request.Inclusions;
        package.AvailableSlots = request.AvailableSlots;
        package.SoldCount = request.SoldCount;
        package.ReservedCount = request.ReservedCount;
        package.Status = request.Status ?? "Normal";
        package.LastUpdatedAt = _clock.Today;
    }

    private static Dictionary<string, string> Validate(PackageRequest request)
    {
        var errors = new Dictionary<string, string>();
        if (string.IsNullOrWhiteSpace(request.Id)) errors["id"] = "Enter a package code.";
        if (string.IsNullOrWhiteSpace(request.PackageName))
            errors["packageName"] = "Enter the package name.";
        if (string.IsNullOrWhiteSpace(request.Destination))
            errors["destination"] = "Enter the destination.";
        if (request.BasePrice < 0)
            errors["basePrice"] = "Base price must be zero or more.";
        if (request.AvailableSlots < 0)
            errors["availableSlots"] = "Available slots must be zero or more.";
        if (request.SoldCount < 0) errors["soldCount"] = "Sold count must be zero or more.";
        if (request.ReservedCount < 0) errors["reservedCount"] = "Reserved count must be zero or more.";
        return errors;
    }

    private static object Dto(TravelPackage p)
    {
        string? imageUrl = p.ImagePath is null
            ? null
            : $"/api/inventory/{Uri.EscapeDataString(p.Code)}/image?v={p.ImagePath}";

        return new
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
            status = p.Status,
            imageUrl,
        };
    }
}

public record PackageRequest(
    string? Id,
    string? PackageName,
    string? Destination,
    string? Duration,
    int BasePrice,
    string? Inclusions,
    int AvailableSlots,
    int SoldCount,
    int ReservedCount,
    string? Status,
    int? Revision = null);
