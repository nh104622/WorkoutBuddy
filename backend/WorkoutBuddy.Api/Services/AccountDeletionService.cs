using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using WorkoutBuddy.Api.Data;
using WorkoutBuddy.Api.Models;

namespace WorkoutBuddy.Api.Services;

public sealed class AccountDeletionService(WorkoutBuddyDbContext db, UserManager<IdentityUser> userManager)
{
    private static readonly TimeSpan ReceiptLifetime = TimeSpan.FromDays(30);

    public static bool IsValidReceipt(string? receipt) =>
        receipt is { Length: 64 } && receipt.All(character =>
            character is >= '0' and <= '9' or >= 'A' and <= 'F');

    private static string HashReceipt(string receipt) =>
        Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes(receipt)));

    public async Task DeleteAsync(IdentityUser user, string? receipt, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await RemoveExpiredReceiptsAsync(cancellationToken);
        if (receipt is not null)
        {
            db.AccountDeletionReceipts.Add(new AccountDeletionReceipt
            {
                TokenHash = HashReceipt(receipt),
                ExpiresAt = DateTimeOffset.UtcNow.Add(ReceiptLifetime),
            });
        }

        var result = await userManager.DeleteAsync(user);
        if (!result.Succeeded)
        {
            throw new InvalidOperationException("The account could not be deleted.");
        }
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task<bool> IsConfirmedAsync(string receipt, CancellationToken cancellationToken)
    {
        await RemoveExpiredReceiptsAsync(cancellationToken);
        var hash = HashReceipt(receipt);
        var now = DateTimeOffset.UtcNow;
        return await db.AccountDeletionReceipts.AnyAsync(
            candidate => candidate.TokenHash == hash && candidate.ExpiresAt > now,
            cancellationToken);
    }

    private Task<int> RemoveExpiredReceiptsAsync(CancellationToken cancellationToken) =>
        db.AccountDeletionReceipts
            .Where(receipt => receipt.ExpiresAt <= DateTimeOffset.UtcNow)
            .ExecuteDeleteAsync(cancellationToken);
}
