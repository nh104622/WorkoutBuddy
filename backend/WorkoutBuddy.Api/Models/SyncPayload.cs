using System.Text.Json;

namespace WorkoutBuddy.Api.Models;

public sealed class SyncPayload
{
    public int Version { get; set; }
    public string OwnerId { get; set; } = string.Empty;
    public List<JsonElement>? Sessions { get; set; }
    public List<JsonElement>? WeightEntries { get; set; }
    public List<JsonElement>? Measurements { get; set; }
    public List<JsonElement>? FoodEntries { get; set; }
    public JsonElement Profile { get; set; }
    public List<string>? Routine { get; set; }
    public JsonElement? Program { get; set; }
    public DateTimeOffset ProfileUpdatedAt { get; set; }
    public DateTimeOffset RoutineUpdatedAt { get; set; }
}
