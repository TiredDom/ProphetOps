using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProphetOps.PostgresMigrations.Migrations
{
    /// <inheritdoc />
    public partial class AddSlotAlerts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SlotAlerts",
                schema: "prophetops",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false),
                    Low = table.Column<int>(type: "integer", nullable: false),
                    Critical = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SlotAlerts", x => x.Id);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SlotAlerts",
                schema: "prophetops");
        }
    }
}
