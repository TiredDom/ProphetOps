namespace ProphetOps.Domain;

/// When a package reads as Low or Critical: at this many open slots or fewer. One setting for every
/// package. It is a number of slots, not a share, because a package's sold count only ever grows.
public class SlotAlerts
{
    public int Id { get; set; } = 1;
    public int Low { get; set; } = 12;
    public int Critical { get; set; } = 5;

    public string StatusOf(int openSlots) =>
        openSlots <= Critical ? "Critical" : openSlots <= Low ? "Low" : "Normal";
}
