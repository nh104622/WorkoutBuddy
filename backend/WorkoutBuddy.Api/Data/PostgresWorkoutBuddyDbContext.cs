using Microsoft.EntityFrameworkCore;

namespace WorkoutBuddy.Api.Data;

public sealed class PostgresWorkoutBuddyDbContext(DbContextOptions<PostgresWorkoutBuddyDbContext> options)
    : WorkoutBuddyDbContext(options);
