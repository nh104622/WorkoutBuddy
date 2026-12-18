namespace WorkoutBuddy.Api.Models;

public sealed class AccountDeletionReceipt
{
    public required string TokenHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
}
