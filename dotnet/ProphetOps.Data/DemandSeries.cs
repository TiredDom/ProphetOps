using ProphetOps.Domain;

namespace ProphetOps.Data;

public enum DemandSeriesSource
{
    InsufficientLiveRecords,
    LiveRecords,
    SampleSeries,
}

/// What each month of the series adds up. Revenue is the study's main measure; booking and
/// passenger counts measure demand by booking date, not by travel date.
public enum DemandMeasure
{
    Revenue,
    Bookings,
    Passengers,
}

public class DemandSeries
{
    public required IReadOnlyList<double> Values { get; init; }

    /// The month the last value belongs to. Forecast step 1 is the month after this.
    public required DateOnly LastMonth { get; init; }

    public required DemandSeriesSource Source { get; init; }

    public DemandMeasure Measure { get; init; } = DemandMeasure.Revenue;

    /// Complete months of real booking history available, whatever the chosen source.
    public required int LiveMonthsAvailable { get; init; }

    /// Months inside the live range that carried no bookings and were filled with zero.
    public required int FilledMonths { get; init; }

    /// Months that actually carried bookings. This, not the span, is what the forecaster has
    /// to learn from.
    public int RecordedMonths => LiveMonthsAvailable - FilledMonths;

    public required int MinimumMonths { get; init; }

    public bool UsingLiveRecords => Source == DemandSeriesSource.LiveRecords;

    public bool UsingSample => Source == DemandSeriesSource.SampleSeries;
}

public static class DemandSeriesBuilder
{
    public const int SeasonLength = 12;

    /// Holt-Winters needs two complete cycles before it can separate level, trend, and season.
    public const int MinimumMonths = 2 * SeasonLength;

    private static readonly DateOnly SampleAnchor = new(2026, 7, 1);

    /// A stray early booking, such as one with a mistyped year, would open the history with years of
    /// zeros. So it starts after the last gap of a year or more that still leaves enough months.
    private static DateOnly FirstMonth(IEnumerable<DateOnly> months)
    {
        var recorded = months.Order().ToList();
        for (var i = recorded.Count - MinimumMonths; i > 0; i--)
            if (recorded[i - 1].AddMonths(SeasonLength) < recorded[i]) return recorded[i];
        return recorded[0];
    }

    /// Builds the monthly series the forecaster consumes: revenue unless another measure is asked
    /// for. Live history is preferred once it covers MinimumMonths. Sample history is only returned
    /// when the caller explicitly opts in, and only for revenue, because the sample is revenue.
    public static DemandSeries Build(
        AppDbContext db,
        DateOnly today,
        bool allowSampleFallback = false,
        DemandMeasure measure = DemandMeasure.Revenue)
    {
        // The running month is still accumulating bookings. Including it would read as a demand
        // collapse every time someone opens the page mid-month, so the series stops last month.
        var lastComplete = new DateOnly(today.Year, today.Month, 1).AddMonths(-1);

        var monthly = db.Bookings
            .Where(Booking.Counted)
            .Where(b => b.BookingDate <= lastComplete.AddMonths(1).AddDays(-1))
            .AsEnumerable()
            .GroupBy(b => new DateOnly(b.BookingDate.Year, b.BookingDate.Month, 1))
            .ToDictionary(g => g.Key, g => measure switch
            {
                DemandMeasure.Bookings => (double)g.Count(),
                DemandMeasure.Passengers => (double)g.Sum(b => (long)b.PassengerCount),
                _ => (double)g.Sum(b => (long)b.GrossRevenue),
            });

        var first = lastComplete;
        var liveMonths = 0;
        var filled = 0;
        var live = new List<double>();

        if (monthly.Count > 0)
        {
            first = FirstMonth(monthly.Keys);

            // Trailing empty months are usually unrecorded rather than genuinely zero, so the series stops
            // at the last month with bookings. Gaps inside the range stay, since dropping them shifts the
            // seasonal alignment.
            var lastRecorded = monthly.Keys.Max();
            var end = lastRecorded < lastComplete ? lastRecorded : lastComplete;

            for (var month = first; month <= end; month = month.AddMonths(1))
            {
                if (monthly.TryGetValue(month, out var value))
                {
                    live.Add(value);
                }
                else
                {
                    live.Add(0);
                    filled++;
                }
            }
            liveMonths = live.Count;
        }

        // Two full seasons of observations, not of calendar. A handful of records scattered across
        // three years spans the minimum while carrying almost no signal.
        if (liveMonths - filled >= MinimumMonths)
        {
            return new DemandSeries
            {
                Values = live,
                LastMonth = first.AddMonths(liveMonths - 1),
                Source = DemandSeriesSource.LiveRecords,
                Measure = measure,
                LiveMonthsAvailable = liveMonths,
                FilledMonths = filled,
                MinimumMonths = MinimumMonths,
            };
        }

        if (!allowSampleFallback || measure != DemandMeasure.Revenue)
        {
            return new DemandSeries
            {
                Values = [],
                LastMonth = monthly.Count > 0
                    ? monthly.Keys.Max()
                    : lastComplete,
                Source = DemandSeriesSource.InsufficientLiveRecords,
                Measure = measure,
                LiveMonthsAvailable = liveMonths,
                FilledMonths = filled,
                MinimumMonths = MinimumMonths,
            };
        }

        return new DemandSeries
        {
            Values = SampleSalesHistory.MonthlyRevenue(SampleAnchor.Year, SampleAnchor.Month)
                .Select(v => (double)v)
                .ToList(),
            LastMonth = SampleAnchor,
            Source = DemandSeriesSource.SampleSeries,
            LiveMonthsAvailable = liveMonths,
            // Reported even though the live range was not used, so a caller can still say how
            // much real history exists and how far off the threshold it is.
            FilledMonths = filled,
            MinimumMonths = MinimumMonths,
        };
    }
}
