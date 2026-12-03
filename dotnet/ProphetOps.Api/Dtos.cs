namespace ProphetOps.Api;

public record LoginRequest(string? Email, string? Password);

public record AuthUser(string Name, string Email, string Role, string DefaultPath);

public record BookingRequest(
    string? Id,
    string? Ds,
    int Y,
    string? Client,
    string? PackageId,
    string? EntryType,
    string? Package,
    string? Destination,
    int GrossRevenue,
    string? PaymentStatus,
    string? BookingStatus,
    string? StaffAssigned,
    string? Source,
    string? Notes,
    bool ConfirmUnusual = false,
    int? Revision = null,
    string? TravelDate = null,
    bool ConfirmDuplicate = false);

public record RebookRequest(string? NewId, string? Reason, string? TravelDate, string? PackageId, int? Revision = null);

public record RefundRequest(string? PaymentStatus, int? Revision = null);

public record BulkRequest(string[]? Ids, string? Action, Dictionary<string, int>? Revisions = null);

public record VoidRequest(string? Reason, int? Revision = null);

public record RevisionRequest(int? Revision);

public record UserRequest(
    string? Name,
    string? Email,
    string? Role,
    string? Password,
    string? Status);
