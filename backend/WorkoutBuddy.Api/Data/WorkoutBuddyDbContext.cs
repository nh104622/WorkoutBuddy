using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using WorkoutBuddy.Api.Models;

namespace WorkoutBuddy.Api.Data;

public class WorkoutBuddyDbContext : IdentityDbContext<IdentityUser>
{
    public WorkoutBuddyDbContext(DbContextOptions<WorkoutBuddyDbContext> options) : base(options) { }

    protected WorkoutBuddyDbContext(DbContextOptions options) : base(options) { }

    public DbSet<RefreshSession> RefreshSessions => Set<RefreshSession>();
    public DbSet<UserFitnessData> UserFitnessData => Set<UserFitnessData>();
    public DbSet<AccountDeletionReceipt> AccountDeletionReceipts => Set<AccountDeletionReceipt>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<AccountDeletionReceipt>(entity =>
        {
            entity.HasKey(receipt => receipt.TokenHash);
            entity.Property(receipt => receipt.TokenHash).HasMaxLength(64).IsRequired();
            entity.HasIndex(receipt => receipt.ExpiresAt);
        });

        builder.Entity<RefreshSession>(entity =>
        {
            entity.HasKey(session => session.Id);
            entity.HasIndex(session => session.TokenHash).IsUnique();
            entity.HasIndex(session => new { session.UserId, session.ExpiresAt });
            entity.Property(session => session.TokenHash).HasMaxLength(64).IsRequired();
            entity.Property(session => session.SecurityStamp).HasMaxLength(256);
            entity.Property(session => session.UserId).HasMaxLength(450).IsRequired();
            entity.HasOne<IdentityUser>().WithMany().HasForeignKey(session => session.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<UserFitnessData>(entity =>
        {
            entity.HasKey(data => data.UserId);
            entity.Property(data => data.UserId).HasMaxLength(450);
            entity.Property(data => data.PayloadJson).IsRequired();
            entity.HasOne<IdentityUser>().WithMany().HasForeignKey(data => data.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
