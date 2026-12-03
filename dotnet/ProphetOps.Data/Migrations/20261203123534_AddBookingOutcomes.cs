using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProphetOps.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddBookingOutcomes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CloseReason",
                table: "Bookings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ClosedAt",
                table: "Bookings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ClosedBy",
                table: "Bookings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RebookedFrom",
                table: "Bookings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RebookedTo",
                table: "Bookings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StatusBeforeClose",
                table: "Bookings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "TravelDate",
                table: "Bookings",
                type: "TEXT",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CloseReason",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "ClosedAt",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "ClosedBy",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "RebookedFrom",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "RebookedTo",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "StatusBeforeClose",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "TravelDate",
                table: "Bookings");
        }
    }
}
