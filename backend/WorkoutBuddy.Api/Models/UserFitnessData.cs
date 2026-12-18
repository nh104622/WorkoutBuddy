namespace WorkoutBuddy.Api.Models;

public sealed class UserFitnessData
{
    public required string UserId { get; set; }
    public required string PayloadJson { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
