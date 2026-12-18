using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using WorkoutBuddy.Api.Data;
using WorkoutBuddy.Api.Models;
using WorkoutBuddy.Api.Services;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException("Configure ConnectionStrings:DefaultConnection.");
var signingKey = builder.Configuration["Jwt:SigningKey"];
if (string.IsNullOrWhiteSpace(signingKey) || System.Text.Encoding.UTF8.GetByteCount(signingKey) < 32)
{
    throw new InvalidOperationException("Configure Jwt:SigningKey with at least 32 bytes.");
}

builder.Services.AddDbContext<WorkoutBuddyDbContext>(options => options.UseSqlServer(connectionString));
builder.Services
    .AddIdentityCore<IdentityUser>(options =>
    {
        options.User.RequireUniqueEmail = true;
        options.Password.RequiredLength = 10;
        options.Password.RequireDigit = true;
        options.Password.RequireUppercase = true;
        options.Password.RequireLowercase = true;
        options.Password.RequireNonAlphanumeric = false;
        options.Lockout.MaxFailedAccessAttempts = 5;
        options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
    })
    .AddEntityFrameworkStores<WorkoutBuddyDbContext>()
    .AddSignInManager();

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"] ?? "WorkoutBuddy.Api",
            ValidateAudience = true,
            ValidAudience = builder.Configuration["Jwt:Audience"] ?? "WorkoutBuddy.Mobile",
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(System.Text.Encoding.UTF8.GetBytes(signingKey)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            NameClaimType = ClaimTypes.NameIdentifier,
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var userId = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                var db = context.HttpContext.RequestServices.GetRequiredService<WorkoutBuddyDbContext>();
                if (userId is null || !await db.Users.AnyAsync(user => user.Id == userId, context.HttpContext.RequestAborted))
                {
                    context.Fail("The account no longer exists.");
                }
            },
        };
    });
builder.Services.AddAuthorization();
builder.Services.AddScoped<TokenService>();
builder.Services.AddScoped<FitnessSyncService>();
builder.Services.AddRateLimiter(options =>
{
    options.AddPolicy("auth", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));
});

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy =>
    {
        if (allowedOrigins.Length > 0)
        {
            policy.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod();
        }
    }));

var app = builder.Build();

if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
app.UseRateLimiter();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));

var auth = app.MapGroup("/api/auth").RequireRateLimiting("auth");

auth.MapPost("/register", async (
    RegisterRequest? request,
    UserManager<IdentityUser> userManager) =>
{
    if (request is null
        || string.IsNullOrWhiteSpace(request.Email)
        || string.IsNullOrEmpty(request.Password))
    {
        return Results.BadRequest(new { message = "Email and password are required." });
    }

    var email = request.Email.Trim();
    if (email.Length > 256 || request.Password.Length > 128)
    {
        return Results.BadRequest(new { message = "Email or password exceeds the allowed length." });
    }

    var user = new IdentityUser { UserName = email, Email = email };
    var result = await userManager.CreateAsync(user, request.Password);
    if (!result.Succeeded)
    {
        return Results.BadRequest(new
        {
            errors = result.Errors.Select(error => new { error.Code, error.Description }),
        });
    }

    return Results.Created("/api/account/me", new { id = user.Id, email = user.Email });
});

auth.MapPost("/login", async (
    LoginRequest? request,
    UserManager<IdentityUser> userManager,
    SignInManager<IdentityUser> signInManager,
    TokenService tokens) =>
{
    if (request is null
        || string.IsNullOrWhiteSpace(request.Email)
        || string.IsNullOrEmpty(request.Password))
    {
        return Results.BadRequest(new { message = "Email and password are required." });
    }

    var user = await userManager.FindByEmailAsync(request.Email.Trim());
    if (user is null)
    {
        return Results.Unauthorized();
    }

    var result = await signInManager.CheckPasswordSignInAsync(user, request.Password, lockoutOnFailure: true);
    if (!result.Succeeded)
    {
        return Results.Unauthorized();
    }

    return Results.Ok(await tokens.IssueAsync(user));
});

auth.MapPost("/refresh", async (
    RefreshRequest? request,
    TokenService tokens,
    CancellationToken cancellationToken) =>
{
    if (request is null || string.IsNullOrWhiteSpace(request.RefreshToken))
    {
        return Results.BadRequest(new { message = "A refresh token is required." });
    }

    var response = await tokens.RefreshAsync(request.RefreshToken, cancellationToken);
    return response is null ? Results.Unauthorized() : Results.Ok(response);
});

auth.MapPost("/logout", async (
    LogoutRequest? request,
    ClaimsPrincipal principal,
    TokenService tokens,
    CancellationToken cancellationToken) =>
{
    if (request is null || string.IsNullOrWhiteSpace(request.RefreshToken))
    {
        return Results.BadRequest(new { message = "A refresh token is required." });
    }

    var userId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
    if (userId is null)
    {
        return Results.Unauthorized();
    }

    await tokens.RevokeAsync(userId, request.RefreshToken, cancellationToken);
    return Results.NoContent();
}).RequireAuthorization();

app.MapGet("/api/account/me", (ClaimsPrincipal principal) =>
{
    var userId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
    var email = principal.FindFirstValue(ClaimTypes.Email);
    return userId is null || email is null
        ? Results.Unauthorized()
        : Results.Ok(new { id = userId, email });
}).RequireAuthorization();

app.MapPost("/api/account/delete", async (
    DeleteAccountRequest? request,
    ClaimsPrincipal principal,
    UserManager<IdentityUser> userManager,
    SignInManager<IdentityUser> signInManager) =>
{
    if (request is null || string.IsNullOrEmpty(request.Password) || request.Password.Length > 128)
    {
        return Results.BadRequest(new { message = "A valid password is required." });
    }

    var userId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
    if (userId is null) return Results.Unauthorized();
    var user = await userManager.FindByIdAsync(userId);
    if (user is null) return Results.Unauthorized();
    var passwordResult = await signInManager.CheckPasswordSignInAsync(user, request.Password, lockoutOnFailure: true);
    if (!passwordResult.Succeeded)
    {
        return Results.BadRequest(new { message = "Unable to verify your password. Check it and try again." });
    }

    var result = await userManager.DeleteAsync(user);
    if (!result.Succeeded)
    {
        throw new InvalidOperationException("The account could not be deleted.");
    }
    return Results.NoContent();
}).RequireAuthorization().RequireRateLimiting("auth")
    .WithName("DeleteAccount")
    .WithSummary("Delete the authenticated account and its synced data");

app.MapPost("/api/sync", async (
    SyncPayload? payload,
    ClaimsPrincipal principal,
    FitnessSyncService syncService,
    CancellationToken cancellationToken) =>
{
    if (payload is null)
    {
        return Results.BadRequest(new { message = "A sync payload is required." });
    }

    var userId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
    if (userId is null)
    {
        return Results.Unauthorized();
    }

    var result = await syncService.SyncAsync(userId, payload, cancellationToken);
    return result.Error is not null
        ? Results.BadRequest(new { message = result.Error })
        : Results.Ok(result.Payload);
}).RequireAuthorization().WithMetadata(new RequestSizeLimitAttribute(5_000_000));

app.MapPost("/api/sync/batches", async (
    SyncPayload? payload,
    ClaimsPrincipal principal,
    FitnessSyncService syncService,
    CancellationToken cancellationToken) =>
{
    var userId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
    if (userId is null) return Results.Unauthorized();
    if (payload is null) return Results.BadRequest(new { message = "A sync payload is required." });
    var result = await syncService.SyncAsync(userId, payload, cancellationToken, batched: true);
    return result.Error is not null
        ? Results.BadRequest(new { message = result.Error })
        : Results.NoContent();
}).RequireAuthorization()
    .WithName("UploadSyncBatch")
    .WithSummary("Merge a batch of offline fitness data")
    .WithMetadata(new RequestSizeLimitAttribute(5_000_000));

app.MapGet("/api/sync/pages", async (
    int? offset,
    string? revision,
    ClaimsPrincipal principal,
    FitnessSyncService syncService,
    CancellationToken cancellationToken) =>
{
    var userId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
    if (userId is null) return Results.Unauthorized();
    var result = await syncService.GetPageAsync(userId, offset ?? 0, revision, cancellationToken);
    if (result.Conflict) return Results.Conflict(new { message = result.Error });
    return result.Error is not null
        ? Results.BadRequest(new { message = result.Error })
        : Results.Ok(result.Page);
}).RequireAuthorization()
    .WithName("GetSyncPage")
    .WithSummary("Download a revision-checked page of fitness data");

app.Run();

public sealed record RegisterRequest(string Email, string Password);
/// <summary>Confirms the current password before account deletion.</summary>
public sealed record DeleteAccountRequest(string Password);
public sealed record LoginRequest(string Email, string Password);
public sealed record RefreshRequest(string RefreshToken);
public sealed record LogoutRequest(string RefreshToken);
