using System.Net;
using System.Security.Claims;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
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

var dataProtection = builder.Services.AddDataProtection().SetApplicationName("WorkoutBuddy.Api");
var keyRingPath = builder.Configuration["DataProtection:KeyRingPath"];
if (!string.IsNullOrWhiteSpace(keyRingPath))
{
    if (!Path.IsPathFullyQualified(keyRingPath) || !Directory.Exists(keyRingPath))
        throw new InvalidOperationException("DataProtection:KeyRingPath must be an existing absolute directory.");
    dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keyRingPath));
}

var keyCertificatePath = builder.Configuration["DataProtection:CertificatePath"];
var keyCertificateBase64 = builder.Configuration["DataProtection:CertificateBase64"];
var keyCertificatePassword = builder.Configuration["DataProtection:CertificatePassword"];
if (!string.IsNullOrWhiteSpace(keyCertificatePath) && !string.IsNullOrWhiteSpace(keyCertificateBase64))
{
    throw new InvalidOperationException("Configure only one Data Protection certificate source.");
}
if (!string.IsNullOrWhiteSpace(keyCertificatePath) || !string.IsNullOrWhiteSpace(keyCertificateBase64))
{
    if (string.IsNullOrWhiteSpace(keyRingPath) || string.IsNullOrEmpty(keyCertificatePassword))
        throw new InvalidOperationException("Configure DataProtection:KeyRingPath and DataProtection:CertificatePassword with the certificate.");
    var certificate = !string.IsNullOrWhiteSpace(keyCertificatePath)
        ? X509CertificateLoader.LoadPkcs12FromFile(keyCertificatePath, keyCertificatePassword, X509KeyStorageFlags.EphemeralKeySet)
        : X509CertificateLoader.LoadPkcs12(Convert.FromBase64String(keyCertificateBase64!), keyCertificatePassword, X509KeyStorageFlags.EphemeralKeySet);
    if (!certificate.HasPrivateKey)
        throw new InvalidOperationException("The Data Protection certificate must contain its private key.");
    dataProtection.ProtectKeysWithCertificate(certificate);
}
else if (!string.IsNullOrEmpty(keyCertificatePassword))
{
    throw new InvalidOperationException("Configure a Data Protection certificate with the certificate password.");
}

var databaseProvider = builder.Configuration["Database:Provider"] ?? "SqlServer";
if (databaseProvider.Equals("Postgres", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddDbContext<PostgresWorkoutBuddyDbContext>(options => options.UseNpgsql(connectionString));
    builder.Services.AddScoped<WorkoutBuddyDbContext>(services => services.GetRequiredService<PostgresWorkoutBuddyDbContext>());
}
else if (databaseProvider.Equals("SqlServer", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddDbContext<WorkoutBuddyDbContext>(options => options.UseSqlServer(connectionString));
}
else
{
    throw new InvalidOperationException("Database:Provider must be SqlServer or Postgres.");
}
builder.Services
    .AddIdentityCore<IdentityUser>(options =>
    {
        options.User.RequireUniqueEmail = true;
        options.SignIn.RequireConfirmedEmail = true;
        options.Password.RequiredLength = 10;
        options.Password.RequireDigit = true;
        options.Password.RequireUppercase = true;
        options.Password.RequireLowercase = true;
        options.Password.RequireNonAlphanumeric = false;
        options.Lockout.MaxFailedAccessAttempts = 5;
        options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
    })
    .AddEntityFrameworkStores<WorkoutBuddyDbContext>()
    .AddSignInManager()
    .AddDefaultTokenProviders();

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
                var stamp = context.Principal?.FindFirstValue("security_stamp");
                if (userId is null || stamp is null || !await db.Users.AnyAsync(
                    user => user.Id == userId && user.EmailConfirmed && user.SecurityStamp == stamp,
                    context.HttpContext.RequestAborted))
                {
                    context.Fail("The account no longer exists.");
                }
            },
        };
    });
builder.Services.AddAuthorization();
builder.Services.AddScoped<TokenService>();
builder.Services.AddScoped<FitnessSyncService>();
builder.Services.AddScoped<AccountDeletionService>();
builder.Services.AddScoped<AccountEmailService>();
builder.Services.AddRateLimiter(options =>
{
    options.AddPolicy("auth", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = builder.Environment.IsDevelopment()
                    ? builder.Configuration.GetValue("Testing:AuthPermitLimit", 10)
                    : 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));
    options.AddPolicy("deletion-status", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 30,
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

var trustedProxies = builder.Configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? [];
var trustedNetworks = builder.Configuration.GetSection("ForwardedHeaders:KnownNetworks").Get<string[]>() ?? [];
var useForwardedHeaders = trustedProxies.Length > 0 || trustedNetworks.Length > 0;
if (useForwardedHeaders)
{
    builder.Services.Configure<ForwardedHeadersOptions>(options =>
    {
        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        options.ForwardLimit = 1;
        options.KnownProxies.Clear();
        options.KnownIPNetworks.Clear();
        foreach (var proxy in trustedProxies)
        {
            if (!IPAddress.TryParse(proxy, out var address))
                throw new InvalidOperationException("ForwardedHeaders:KnownProxies must contain valid IP addresses.");
            options.KnownProxies.Add(address);
        }
        foreach (var network in trustedNetworks)
        {
            if (!System.Net.IPNetwork.TryParse(network, out var range) || range.PrefixLength == 0)
                throw new InvalidOperationException("ForwardedHeaders:KnownNetworks must contain non-default CIDR ranges.");
            options.KnownIPNetworks.Add(range);
        }
    });
}

var app = builder.Build();

if (useForwardedHeaders)
{
    app.UseForwardedHeaders();
}
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
app.UseRateLimiter();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

app.Use(async (context, next) =>
{
    if (context.Request.Path == "/delete-account.html" || context.Request.Path == "/account-action.html")
    {
        context.Response.OnStarting(() =>
        {
            context.Response.Headers.ContentSecurityPolicy =
                "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
            context.Response.Headers.CacheControl = "no-store";
            context.Response.Headers.XContentTypeOptions = "nosniff";
            context.Response.Headers["Referrer-Policy"] = "no-referrer";
            return Task.CompletedTask;
        });
    }
    await next();
});
app.MapStaticAssets();

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));

var auth = app.MapGroup("/api/auth").RequireRateLimiting("auth");

auth.MapPost("/register", async (
    RegisterRequest? request,
    UserManager<IdentityUser> userManager,
    AccountEmailService emailService,
    CancellationToken cancellationToken) =>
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

    await emailService.SendAsync(user, await userManager.GenerateEmailConfirmationTokenAsync(user), "verify", cancellationToken);
    return Results.Created("/api/account/me", new { id = user.Id, email = user.Email });
});

auth.MapPost("/request-email", async (
    AccountEmailRequest? request,
    UserManager<IdentityUser> userManager,
    AccountEmailService emailService,
    CancellationToken cancellationToken) =>
{
    if (request is null || string.IsNullOrWhiteSpace(request.Email) || request.Email.Length > 256
        || request.Purpose is not ("verify" or "reset"))
        return Results.BadRequest(new { message = "A valid email and purpose are required." });
    var user = await userManager.FindByEmailAsync(request.Email.Trim());
    if (user is not null && (request.Purpose == "reset" || !user.EmailConfirmed))
    {
        var token = request.Purpose == "verify"
            ? await userManager.GenerateEmailConfirmationTokenAsync(user)
            : await userManager.GeneratePasswordResetTokenAsync(user);
        await emailService.SendAsync(user, token, request.Purpose, cancellationToken);
    }
    return Results.NoContent();
}).WithName("RequestAccountEmail").WithSummary("Request a verification or password reset email");

auth.MapPost("/complete-email-action", async (
    CompleteEmailActionRequest? request,
    UserManager<IdentityUser> userManager,
    WorkoutBuddyDbContext db,
    CancellationToken cancellationToken) =>
{
    if (request is null || request.User is null || request.Token is null
        || request.User.Length > 1024 || request.Token.Length > 4096
        || request.Purpose is not ("verify" or "reset")
        || (request.Purpose == "reset" && (string.IsNullOrEmpty(request.Password) || request.Password.Length > 128)))
        return Results.BadRequest(new { message = "The request is invalid." });
    string userId;
    string token;
    try
    {
        userId = Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(request.User));
        token = Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(request.Token));
    }
    catch (FormatException)
    {
        return Results.BadRequest(new { message = "The link is invalid or expired." });
    }
    await using var transaction = await db.Database.BeginTransactionAsync(
        System.Data.IsolationLevel.Serializable, cancellationToken);
    var user = await userManager.FindByIdAsync(userId);
    if (user is null) return Results.BadRequest(new { message = "The link is invalid or expired." });
    var result = request.Purpose == "verify"
        ? await userManager.ConfirmEmailAsync(user, token)
        : await userManager.ResetPasswordAsync(user, token, request.Password!);
    if (!result.Succeeded)
        return Results.BadRequest(new { message = "The link is invalid or expired, or the new password does not meet requirements." });
    await db.RefreshSessions.Where(session => session.UserId == user.Id).ExecuteDeleteAsync(cancellationToken);
    if (request.Purpose == "verify")
    {
        var stampResult = await userManager.UpdateSecurityStampAsync(user);
        if (!stampResult.Succeeded) throw new InvalidOperationException("Unable to invalidate previous sessions.");
    }
    await transaction.CommitAsync(cancellationToken);
    return Results.NoContent();
}).WithName("CompleteAccountEmailAction").WithSummary("Confirm an email address or reset a password");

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
    SignInManager<IdentityUser> signInManager,
    AccountDeletionService deletionService,
    CancellationToken cancellationToken) =>
{
    if (request is null || string.IsNullOrEmpty(request.Password) || request.Password.Length > 128)
    {
        return Results.BadRequest(new { message = "A valid password is required." });
    }
    if (request.Receipt is not null && !AccountDeletionService.IsValidReceipt(request.Receipt))
    {
        return Results.BadRequest(new { message = "The deletion receipt is invalid." });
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

    await deletionService.DeleteAsync(user, request.Receipt, cancellationToken);
    return Results.NoContent();
}).RequireAuthorization().RequireRateLimiting("auth")
    .WithName("DeleteAccount")
    .WithSummary("Delete the authenticated account and its synced data");

app.MapPost("/api/account/deletion-status", async (
    DeletionStatusRequest? request,
    AccountDeletionService deletionService,
    CancellationToken cancellationToken) =>
{
    if (!AccountDeletionService.IsValidReceipt(request?.Receipt))
    {
        return Results.BadRequest(new { message = "A valid deletion receipt is required." });
    }
    return await deletionService.IsConfirmedAsync(request!.Receipt, cancellationToken)
        ? Results.NoContent()
        : Results.NotFound();
}).RequireRateLimiting("deletion-status")
    .WithName("GetAccountDeletionStatus")
    .WithSummary("Check whether an account deletion was confirmed");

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
/// <summary>Requests a verification or password reset email.</summary>
public sealed record AccountEmailRequest(string Email, string Purpose);
/// <summary>Completes an email verification or password reset using a secret token.</summary>
public sealed record CompleteEmailActionRequest(string User, string Token, string Purpose, string? Password);
/// <summary>Confirms the current password before account deletion.</summary>
public sealed record DeleteAccountRequest(string Password, string? Receipt = null);
/// <summary>Contains the secret receipt used to confirm account deletion.</summary>
public sealed record DeletionStatusRequest(string Receipt);
public sealed record LoginRequest(string Email, string Password);
public sealed record RefreshRequest(string RefreshToken);
public sealed record LogoutRequest(string RefreshToken);
