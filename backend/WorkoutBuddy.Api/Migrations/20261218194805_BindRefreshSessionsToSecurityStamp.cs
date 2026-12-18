using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace WorkoutBuddy.Api.Migrations
{
    /// <inheritdoc />
    public partial class BindRefreshSessionsToSecurityStamp : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SecurityStamp",
                table: "RefreshSessions",
                type: "nvarchar(256)",
                maxLength: 256,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SecurityStamp",
                table: "RefreshSessions");
        }
    }
}
