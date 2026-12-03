using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProphetOps.PostgresMigrations.Migrations
{
    /// <inheritdoc />
    public partial class AddBookingOutcomes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CloseReason",
                schema: "prophetops",
                table: "Bookings",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ClosedAt",
                schema: "prophetops",
                table: "Bookings",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ClosedBy",
                schema: "prophetops",
                table: "Bookings",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RebookedFrom",
                schema: "prophetops",
                table: "Bookings",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RebookedTo",
                schema: "prophetops",
                table: "Bookings",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StatusBeforeClose",
                schema: "prophetops",
                table: "Bookings",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "TravelDate",
                schema: "prophetops",
                table: "Bookings",
                type: "date",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CloseReason",
                schema: "prophetops",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "ClosedAt",
                schema: "prophetops",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "ClosedBy",
                schema: "prophetops",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "RebookedFrom",
                schema: "prophetops",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "RebookedTo",
                schema: "prophetops",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "StatusBeforeClose",
                schema: "prophetops",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "TravelDate",
                schema: "prophetops",
                table: "Bookings");
        }
    }
}
