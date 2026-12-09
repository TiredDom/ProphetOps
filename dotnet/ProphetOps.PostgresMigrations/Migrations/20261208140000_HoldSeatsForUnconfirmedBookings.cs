using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProphetOps.PostgresMigrations.Migrations
{
    /// <summary>
    /// Seats on hold now come from the bookings: each package's ReservedCount becomes the passengers
    /// of its bookings that are not confirmed yet (Pending or Reserved). Until now those passengers
    /// were counted as sold, and the holds typed into the package form had no booking behind them, so
    /// both settle into sold. The open seats, and so each package's status, stay as they were.
    /// </summary>
    public partial class HoldSeatsForUnconfirmedBookings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE prophetops."TravelPackages" AS p
                SET "SoldCount" = GREATEST(0, p."SoldCount" + p."ReservedCount" - h.held),
                    "ReservedCount" = h.held,
                    "Revision" = p."Revision" + 1
                FROM (
                    SELECT t."Id",
                           COALESCE(SUM(b."PassengerCount") FILTER (
                               WHERE b."VoidedAt" IS NULL AND b."ClosedAt" IS NULL
                                 AND b."BookingStatus" IN ('Pending', 'Reserved')), 0)::integer AS held
                    FROM prophetops."TravelPackages" AS t
                    LEFT JOIN prophetops."Bookings" AS b ON b."TravelPackageId" = t."Id"
                    GROUP BY t."Id"
                ) AS h
                WHERE h."Id" = p."Id" AND p."ReservedCount" <> h.held;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Before, a booking's seats were sold from the start and nothing was on hold.
            migrationBuilder.Sql("""
                UPDATE prophetops."TravelPackages"
                SET "SoldCount" = "SoldCount" + "ReservedCount",
                    "ReservedCount" = 0,
                    "Revision" = "Revision" + 1
                WHERE "ReservedCount" <> 0;
                """);
        }
    }
}
