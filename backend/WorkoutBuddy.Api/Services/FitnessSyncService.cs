using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using WorkoutBuddy.Api.Data;
using WorkoutBuddy.Api.Models;

namespace WorkoutBuddy.Api.Services;

public sealed class FitnessSyncService(WorkoutBuddyDbContext db)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly HashSet<string> RoutineDays = new(StringComparer.Ordinal)
    {
        "Chest", "Back", "Legs", "Arms", "Shoulders", "Core", "Cardio", "Rest",
    };

    public async Task<SyncResult> SyncAsync(
        string userId,
        SyncPayload incoming,
        CancellationToken cancellationToken)
    {
        var validationError = Validate(userId, incoming);
        if (validationError is not null)
        {
            return new SyncResult(null, validationError);
        }

        await using var transaction = await db.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.Serializable,
            cancellationToken);

        var stored = await db.UserFitnessData.SingleOrDefaultAsync(
            record => record.UserId == userId,
            cancellationToken);
        var existing = stored is null
            ? new SyncPayload { OwnerId = userId }
            : JsonSerializer.Deserialize<SyncPayload>(stored.PayloadJson, JsonOptions)
                ?? throw new InvalidOperationException("Stored fitness data could not be read.");

        var sessions = MergeRecords(existing.Sessions, incoming.Sessions);
        var weightEntries = MergeRecords(existing.WeightEntries, incoming.WeightEntries);
        var measurements = MergeRecords(existing.Measurements, incoming.Measurements);
        var foodEntries = MergeRecords(existing.FoodEntries, incoming.FoodEntries);
        if (sessions is null || weightEntries is null || measurements is null || foodEntries is null)
        {
            return new SyncResult(null, "This account has too many activity records to sync.");
        }

        var merged = new SyncPayload
        {
            Version = 1,
            OwnerId = userId,
            Sessions = sessions,
            WeightEntries = weightEntries,
            Measurements = measurements,
            FoodEntries = foodEntries,
            Profile = incoming.ProfileUpdatedAt >= existing.ProfileUpdatedAt
                ? incoming.Profile.Clone()
                : existing.Profile.Clone(),
            ProfileUpdatedAt = incoming.ProfileUpdatedAt >= existing.ProfileUpdatedAt
                ? incoming.ProfileUpdatedAt
                : existing.ProfileUpdatedAt,
            Routine = incoming.RoutineUpdatedAt >= existing.RoutineUpdatedAt
                ? incoming.Routine
                : existing.Routine,
            Program = incoming.RoutineUpdatedAt >= existing.RoutineUpdatedAt
                && incoming.Program is not null
                    ? incoming.Program.Value.Clone()
                    : existing.Program?.Clone(),
            RoutineUpdatedAt = incoming.RoutineUpdatedAt >= existing.RoutineUpdatedAt
                ? incoming.RoutineUpdatedAt
                : existing.RoutineUpdatedAt,
        };

        var json = JsonSerializer.Serialize(merged, JsonOptions);
        if (stored is null)
        {
            db.UserFitnessData.Add(new UserFitnessData { UserId = userId, PayloadJson = json });
        }
        else
        {
            stored.PayloadJson = json;
            stored.UpdatedAt = DateTimeOffset.UtcNow;
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new SyncResult(merged, null);
    }

    private static string? Validate(string userId, SyncPayload payload)
    {
        if (payload.Version != 1 || !string.Equals(payload.OwnerId, userId, StringComparison.Ordinal))
        {
            return "The sync payload is invalid for this account.";
        }

        if (payload.Profile.ValueKind != JsonValueKind.Object)
        {
            return "The profile payload is invalid.";
        }

        if (payload.Program is { ValueKind: not JsonValueKind.Object })
        {
            return "The workout program payload is invalid.";
        }

        if (payload.Routine is null || payload.Routine.Count > RoutineDays.Count
            || payload.Routine.Any(day => !RoutineDays.Contains(day))
            || payload.Routine.Distinct(StringComparer.Ordinal).Count() != payload.Routine.Count)
        {
            return "The routine payload is invalid.";
        }

        foreach (var records in new[] { payload.Sessions, payload.WeightEntries, payload.Measurements, payload.FoodEntries })
        {
            if (records is null || records.Count > 5000
                || records.Any(record => !IsValidRecord(record)))
            {
                return "One or more activity records are invalid.";
            }
        }

        return null;
    }

    private static bool IsValidRecord(JsonElement record)
    {
        if (record.ValueKind != JsonValueKind.Object
            || !record.TryGetProperty("id", out var id)
            || id.ValueKind != JsonValueKind.String
            || string.IsNullOrWhiteSpace(id.GetString())
            || !record.TryGetProperty("date", out var date)
            || date.ValueKind != JsonValueKind.String)
        {
            return false;
        }

        return DateOnly.TryParseExact(
            date.GetString(),
            "yyyy-MM-dd",
            CultureInfo.InvariantCulture,
            DateTimeStyles.None,
            out _);
    }

    private static List<JsonElement>? MergeRecords(
        List<JsonElement>? existing,
        List<JsonElement>? incoming)
    {
        var recordsById = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        AddRecords(existing);
        AddRecords(incoming);
        if (recordsById.Count > 20_000)
        {
            return null;
        }

        return recordsById.Values
            .OrderByDescending(record => record.GetProperty("date").GetString(), StringComparer.Ordinal)
            .ThenBy(record => record.GetProperty("id").GetString(), StringComparer.Ordinal)
            .ToList();

        void AddRecords(IEnumerable<JsonElement>? records)
        {
            if (records is null)
            {
                return;
            }

            foreach (var record in records)
            {
                recordsById[record.GetProperty("id").GetString()!] = record.Clone();
            }
        }
    }
}

public sealed record SyncResult(SyncPayload? Payload, string? Error);
