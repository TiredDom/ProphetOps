using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProphetOps.Data.Migrations
{
    /// <summary>
    /// Seats on hold now come from the bookings: each package's ReservedCount becomes the passengers
    /// of its bookings that are not confirmed yet (Pending or Reserved). Until now those passengers
    /// were counted as sold, and the holds typed into the package form had no booking behind them, so
    /// both settle into sold. The open seats, and so each package's status, stay as they were.
    /// </summary>
    public partial class HoldSeatsForUnconfirmedBookings : Migration
    {
        private const string Held = """
            COALESCE((SELECT SUM(b."PassengerCount") FROM "Bookings" AS b
                WHERE b."TravelPackageId" = "TravelPackages"."Id"
                  AND b."VoidedAt" IS NULL AND b."ClosedAt" IS NULL
                  AND b."BookingStatus" IN ('Pending', 'Reserved')), 0)
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql($"""
                UPDATE "TravelPackages"
                SET "SoldCount" = MAX(0, "SoldCount" + "ReservedCount" - {Held}),
                    "ReservedCount" = {Held},
                    "Revision" = "Revision" + 1
                WHERE "ReservedCount" <> {Held};
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Before, a booking's seats were sold from the start and nothing was on hold.
            migrationBuilder.Sql("""
                UPDATE "TravelPackages"
                SET "SoldCount" = "SoldCount" + "ReservedCount",
                    "ReservedCount" = 0,
                    "Revision" = "Revision" + 1
                WHERE "ReservedCount" <> 0;
                """);
        }
    }
}
