using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using WorkoutBuddy.Api.Data;
using WorkoutBuddy.Api.Models;

namespace WorkoutBuddy.Api.Services;

public sealed class TokenService(
    WorkoutBuddyDbContext db,
    IConfiguration configuration,
    UserManager<IdentityUser> userManager)
{
    private static readonly TimeSpan AccessTokenLifetime = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan RefreshTokenLifetime = TimeSpan.FromDays(30);

    public async Task<TokenResponse> IssueAsync(IdentityUser user, CancellationToken cancellationToken = default)
    {
        var refreshToken = CreateRefreshToken();
        db.RefreshSessions.Add(new RefreshSession
        {
            UserId = user.Id,
            TokenHash = HashToken(refreshToken),
            SecurityStamp = user.SecurityStamp,
            ExpiresAt = DateTimeOffset.UtcNow.Add(RefreshTokenLifetime),
        });
        await db.SaveChangesAsync(cancellationToken);
        return CreateResponse(user, refreshToken);
    }

    public async Task<TokenResponse?> RefreshAsync(string refreshToken, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(refreshToken) || refreshToken.Length > 200)
        {
            return null;
        }

        await using var transaction = await db.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.Serializable,
            cancellationToken);

        var tokenHash = HashToken(refreshToken);
        var session = await db.RefreshSessions.SingleOrDefaultAsync(
            candidate => candidate.TokenHash == tokenHash,
            cancellationToken);
        if (session is null || session.RevokedAt is not null || session.ExpiresAt <= DateTimeOffset.UtcNow)
        {
            return null;
        }

        var user = await userManager.FindByIdAsync(session.UserId);
        if (user is null || !user.EmailConfirmed || session.SecurityStamp is null || session.SecurityStamp != user.SecurityStamp)
        {
            return null;
        }

        session.RevokedAt = DateTimeOffset.UtcNow;
        var nextRefreshToken = CreateRefreshToken();
        db.RefreshSessions.Add(new RefreshSession
        {
            UserId = user.Id,
            TokenHash = HashToken(nextRefreshToken),
            SecurityStamp = user.SecurityStamp,
            ExpiresAt = DateTimeOffset.UtcNow.Add(RefreshTokenLifetime),
        });
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return CreateResponse(user, nextRefreshToken);
    }

    public async Task RevokeAsync(string userId, string refreshToken, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(refreshToken) || refreshToken.Length > 200)
        {
            return;
        }

        var tokenHash = HashToken(refreshToken);
        var session = await db.RefreshSessions.SingleOrDefaultAsync(
            candidate => candidate.UserId == userId && candidate.TokenHash == tokenHash,
            cancellationToken);
        if (session is not null && session.RevokedAt is null)
        {
            session.RevokedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(cancellationToken);
        }
    }

    private TokenResponse CreateResponse(IdentityUser user, string refreshToken)
    {
        var now = DateTime.UtcNow;
        var expiresAt = now.Add(AccessTokenLifetime);
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id),
            new Claim(ClaimTypes.Email, user.Email ?? string.Empty),
            new Claim("security_stamp", user.SecurityStamp ?? throw new InvalidOperationException("Missing security stamp.")),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
        };
        var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(configuration["Jwt:SigningKey"]!));
        var credentials = new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            issuer: configuration["Jwt:Issuer"] ?? "WorkoutBuddy.Api",
            audience: configuration["Jwt:Audience"] ?? "WorkoutBuddy.Mobile",
            claims: claims,
            notBefore: now,
            expires: expiresAt,
            signingCredentials: credentials);
        return new TokenResponse(
            user.Id,
            user.Email ?? string.Empty,
            new JwtSecurityTokenHandler().WriteToken(token),
            (int)AccessTokenLifetime.TotalSeconds,
            refreshToken);
    }

    private static string CreateRefreshToken() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    private static string HashToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}

public sealed record TokenResponse(
    string UserId,
    string Email,
    string AccessToken,
    int ExpiresIn,
    string RefreshToken);
