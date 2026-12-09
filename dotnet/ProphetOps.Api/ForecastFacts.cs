using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using ProphetOps.Data;
using ProphetOps.Forecasting;

namespace ProphetOps.Api;

/// One forecast month: the Holt-Winters figure and its 80% range.
public sealed record FactMonth(string Month, double Value, double Lower, double Upper);

/// How the forecast did on recorded months it had not seen (the rolling-origin test).
public sealed record FactTest(
    string From,
    string To,
    int PastMonths,
    int Forecasts,
    double? Mape,
    double? SameMonthLastYearMape,
    int InsideRange,
    double CoveragePercent,
    double? SmallerMissPercent);

/// Everything an explanation of the forecast may speak of: agency-wide monthly totals, the
/// Holt-Winters forecast with its range, and the accuracy test. No client, booking, package or
/// person is in here, which is what makes it safe to hand to a writing service.
public sealed record ForecastFacts(
    DemandMeasure Measure,
    bool SampleFigures,
    string LastRecordedMonth,
    double LastRecordedValue,
    IReadOnlyList<FactMonth> Months,
    double SixMonthTotal,
    string Direction,
    double ChangePercent,
    string PeakMonth,
    double PeakValue,
    IReadOnlyList<string> PassedMonths,
    FactTest? Test)
{
    /// The facts behind the forecast Home shows for this measure, or null when there is no
    /// forecast yet. Figures are rounded as they are shown: whole pesos or whole counts.
    public static ForecastFacts? Build(AppDbContext db, DateOnly today, bool allowSample, DemandMeasure measure)
    {
        var demand = DemandSeriesBuilder.Build(db, today, allowSample, measure);
        if (!demand.UsingLiveRecords && !demand.UsingSample) return null;

        var series = demand.Values;
        var forecast = HoltWintersForecaster.Forecast(series, DemandSeriesBuilder.SeasonLength, 6);
        if (!forecast.Ok || forecast.Forecast is not { Count: > 0 } steps) return null;

        var anchor = demand.LastMonth;
        string Label(DateOnly month) => month.ToString("MMMM yyyy", CultureInfo.InvariantCulture);

        var months = steps
            .Select(s => new FactMonth(Label(anchor.AddMonths(s.Step)), Math.Round(s.Value), Math.Round(s.Lower), Math.Round(s.Upper)))
            .ToList();
        var (direction, changePercent) = ForecastTrend.Of(series, steps);
        var peak = ForecastTrend.Peak(steps)!;

        var thisMonth = new DateOnly(today.Year, today.Month, 1);
        var last = new DateOnly(anchor.Year, anchor.Month, 1);
        var passed = steps.Select(s => last.AddMonths(s.Step)).Where(m => m < thisMonth).Select(Label).ToList();

        return new ForecastFacts(
            measure,
            demand.UsingSample,
            Label(anchor),
            Math.Round(series[^1]),
            months,
            months.Sum(m => m.Value),
            direction,
            changePercent,
            Label(anchor.AddMonths(peak.Step)),
            Math.Round(peak.Value),
            passed,
            AccuracyTest(series, anchor, Label));
    }

    private static FactTest? AccuracyTest(IReadOnlyList<double> series, DateOnly anchor, Func<DateOnly, string> label)
    {
        var test = RollingOriginEvaluation.Evaluate(series, DemandSeriesBuilder.SeasonLength, 6);
        if (!test.Ok || test.Overall is not { } overall) return null;

        var first = anchor.AddMonths(-(series.Count - 1));
        return new FactTest(
            label(first.AddMonths(test.FirstOrigin)),
            label(first.AddMonths(test.MonthsAvailable - 1)),
            test.Origins,
            overall.Forecasts,
            overall.Mape is { } mape ? Math.Round(mape, 1) : null,
            overall.SeasonalNaiveMape is { } naive ? Math.Round(naive, 1) : null,
            overall.InsideRange,
            Math.Round(overall.Coverage * 100),
            overall.SkillVsSeasonalNaive is { } skill ? Math.Round(skill * 100) : null);
    }

    public string Amount(double value) => Measure switch
    {
        DemandMeasure.Bookings => $"{Whole(value)} {(Math.Round(value) == 1 ? "booking" : "bookings")}",
        DemandMeasure.Passengers => $"{Whole(value)} {(Math.Round(value) == 1 ? "passenger" : "passengers")}",
        _ => "₱" + Whole(value),
    };

    public static string Whole(double value) => Math.Round(value).ToString("N0", CultureInfo.InvariantCulture);

    public static string Percent(double value) => Math.Round(value, 1).ToString("0.#", CultureInfo.InvariantCulture) + "%";

    /// The facts as the writing service reads them: the same figures, already worded and rounded,
    /// so that it can repeat them rather than work anything out.
    public JsonObject ForWriter()
    {
        var facts = new JsonObject
        {
            ["measure"] = Measure switch
            {
                DemandMeasure.Bookings => "number of bookings a month, counted by booking date",
                DemandMeasure.Passengers => "number of passengers a month, counted by booking date",
                _ => "booking revenue a month, in Philippine pesos (not profit, not cash received)",
            },
            ["figures"] = SampleFigures ? "demonstration figures, not the agency's records" : "the agency's recorded bookings",
            ["method"] = "Holt-Winters (additive) with a 12-month season; each forecast month has an 80% range",
            ["lastRecordedMonth"] = LastRecordedMonth,
            ["lastRecordedFigure"] = Amount(LastRecordedValue),
            ["forecastMonths"] = new JsonArray(Months.Select(m => (JsonNode)new JsonObject
            {
                ["month"] = m.Month,
                ["forecast"] = Amount(m.Value),
                ["likelyRange"] = $"{Amount(m.Lower)} to {Amount(m.Upper)}",
            }).ToArray()),
            ["sixMonthTotal"] = Amount(SixMonthTotal),
            ["direction"] = Direction,
            ["changeAgainstLastSixRecordedMonths"] = (ChangePercent > 0 ? "+" : ChangePercent < 0 ? "-" : "") + Percent(Math.Abs(ChangePercent)),
            ["highestForecastMonth"] = new JsonObject { ["month"] = PeakMonth, ["forecast"] = Amount(PeakValue) },
            ["forecastMonthsAlreadyPassedWithNoBookingsRecorded"] = new JsonArray(PassedMonths.Select(m => (JsonNode)JsonValue.Create(m)).ToArray()),
        };

        facts["accuracyTestOnUnseenMonths"] = Test is null
            ? "not available yet: it needs at least 25 recorded months"
            : new JsonObject
            {
                ["pastMonthsTestedFrom"] = Test.PastMonths,
                ["testedMonths"] = $"{Test.From} to {Test.To}",
                ["forecastsChecked"] = Test.Forecasts,
                ["averageMiss"] = Test.Mape is { } mape ? Percent(mape) : "not available",
                ["sameMonthLastYearAverageMiss"] = Test.SameMonthLastYearMape is { } naive ? Percent(naive) : "not available",
                ["insideTheRange"] = $"{Test.InsideRange} of {Test.Forecasts}",
                ["insideTheRangeShare"] = Percent(Test.CoveragePercent),
                ["rangeAimsFor"] = "about 8 in 10",
                ["smallerMissThanSameMonthLastYear"] = Test.SmallerMissPercent is { } skill ? Percent(skill) : "not available",
            };
        return facts;
    }

    // The peso sign stays readable: this is text for the writer, never put into a page.
    private static readonly JsonSerializerOptions WriterJson = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public string ForWriterJson() => ForWriter().ToJsonString(WriterJson);
}

/// ProphetOps' own wording of the forecast, written by rules from the facts alone. It is always
/// available, and it is what is shown whenever the optional writing service is off or fails.
public static class ForecastWording
{
    /// Written for the people who run the agency, not for statisticians: amounts rounded the way
    /// Home shows them (₱2.10M), no "80% range" or "average error", and each comparison saying what
    /// it is set against. Every figure is still one of the forecast's own.
    public static (string Summary, IReadOnlyList<string> Points) Write(ForecastFacts facts)
    {
        var first = facts.Months[0].Month;
        var last = facts.Months[^1].Month;
        var (subject, verb, pronoun) = facts.Measure switch
        {
            DemandMeasure.Bookings => ("Bookings", "are", "they come"),
            DemandMeasure.Passengers => ("Passenger numbers", "are", "they come"),
            _ => ("Booking revenue", "is", "it comes"),
        };

        var change = Math.Round(Math.Abs(facts.ChangePercent), MidpointRounding.AwayFromZero);
        var recent = $"the six months up to {facts.LastRecordedMonth}";
        var against = facts.Direction switch
        {
            "up" when change >= 1 => $"about {Whole(change)}% more than {recent}",
            "down" when change >= 1 => $"about {Whole(change)}% less than {recent}",
            _ => $"about the same as {recent}",
        };
        var summary =
            $"{subject} {verb} expected to be highest in {facts.PeakMonth}, at about {Short(facts, facts.PeakValue)}. " +
            $"From {first} to {last} {pronoun} to about {Short(facts, facts.SixMonthTotal)}, {against}.";

        var peak = facts.Months.First(m => m.Month == facts.PeakMonth);
        var points = new List<string>
        {
            $"No forecast is exact: {facts.PeakMonth} could come in anywhere from about {Short(facts, peak.Lower)} to {Short(facts, peak.Upper)}. " +
            "About 8 months in 10 should land inside the likely range shown on the chart.",
        };

        if (facts.Test is { } test)
        {
            var tried = $"Tried on {ForecastFacts.Whole(test.Forecasts)} forecasts of past months it had not seen";
            var landed = $"The actual figure landed inside the likely range {ForecastFacts.Whole(test.InsideRange)} times out of {ForecastFacts.Whole(test.Forecasts)}.";
            points.Add(test.Mape is { } mape && test.SameMonthLastYearMape is { } naive
                ? $"{tried}, it was off by about {Whole(mape)}% on average, {Against(mape, naive)}. {landed}"
                : $"{tried}: {landed[0..1].ToLowerInvariant()}{landed[1..]}");
        }
        else
        {
            points.Add("There are not yet enough recorded months to try it out on past months.");
        }

        if (facts.SampleFigures)
            points.Add("These are demonstration figures, not the agency's records.");
        else if (facts.PassedMonths.Count > 0)
            points.Add($"No bookings are recorded for {MonthSpan(facts.PassedMonths)}, so the forecast is based on bookings up to {facts.LastRecordedMonth}. Record those months to bring it up to date.");
        else
            points.Add($"It is based on the bookings recorded up to {facts.LastRecordedMonth}.");

        return (summary, points);
    }

    /// Says which way the comparison went, so a forecast that did worse than the simple guess reads so.
    private static string Against(double mape, double naive)
    {
        var guess = $"simply using last year's figure for the same month (about {Whole(naive)}%)";
        var (ours, theirs) = (Math.Round(mape, MidpointRounding.AwayFromZero), Math.Round(naive, MidpointRounding.AwayFromZero));
        if (ours < theirs) return "less than " + guess;
        if (ours > theirs) return "more than " + guess;
        return "about the same as " + guess;
    }

    private static string Whole(double value) =>
        Math.Round(value, MidpointRounding.AwayFromZero).ToString("0", CultureInfo.InvariantCulture);

    /// Pesos as Home's headline writes them, "₱2.10M" or "₱950k"; counts in full, "105 passengers".
    private static string Short(ForecastFacts facts, double value)
    {
        if (facts.Measure != DemandMeasure.Revenue) return facts.Amount(value);
        var size = Math.Abs(value);
        if (size >= 1_000_000) return "₱" + Math.Round(value / 1_000_000, 2, MidpointRounding.AwayFromZero).ToString("0.00", CultureInfo.InvariantCulture) + "M";
        if (size >= 1_000) return "₱" + Whole(value / 1_000) + "k";
        return "₱" + Whole(value);
    }

    /// Months in a row, as the bands say them: "August–November 2026", "November 2026 – January 2027".
    private static string MonthSpan(IReadOnlyList<string> months)
    {
        if (months.Count <= 1) return months.FirstOrDefault() ?? "";
        var (first, last) = (months[0], months[^1]);
        return first[^4..] == last[^4..] ? $"{first[..^5]}–{last}" : $"{first} – {last}";
    }
}
