using System.Net;
using System.Net.Mail;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;

namespace WorkoutBuddy.Api.Services;

public sealed class AccountEmailService(IConfiguration configuration, IWebHostEnvironment environment)
{
    public async Task SendAsync(IdentityUser user, string token, string purpose, CancellationToken cancellationToken)
    {
        var host = configuration["Email:Smtp:Host"];
        var sender = configuration["Email:From"];
        var publicUrl = configuration["Email:PublicUrl"];
        if (string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(sender)
            || !Uri.TryCreate(publicUrl, UriKind.Absolute, out var origin)
            || (origin.Scheme != Uri.UriSchemeHttps && !(environment.IsDevelopment() && origin.IsLoopback)))
        {
            throw new InvalidOperationException("Configure Email:Smtp:Host, Email:From and an HTTPS Email:PublicUrl.");
        }

        var fragment = QueryString.Create(new Dictionary<string, string?>
        {
            ["action"] = purpose,
            ["user"] = WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(user.Id)),
            ["token"] = WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token)),
        }).ToString().TrimStart('?');
        var link = new Uri(origin, "/account-action.html").AbsoluteUri + "#" + fragment;
        using var message = new MailMessage(sender, user.Email!)
        {
            Subject = purpose == "verify" ? "Verify your Workout Buddy email" : "Reset your Workout Buddy password",
            Body = $"Open this link to {(purpose == "verify" ? "verify your email" : "reset your password")}:\n\n{link}\n\nIf you did not request this, you can ignore this message.",
        };
        var insecureLocal = environment.IsDevelopment()
            && configuration.GetValue<bool>("Email:Smtp:AllowInsecureLocal")
            && (host.Equals("localhost", StringComparison.OrdinalIgnoreCase) || host == "127.0.0.1" || host == "::1");
        using var client = new SmtpClient(host, configuration.GetValue("Email:Smtp:Port", 587))
        {
            EnableSsl = !insecureLocal,
            Credentials = new NetworkCredential(configuration["Email:Smtp:Username"], configuration["Email:Smtp:Password"]),
            Timeout = 15000,
        };
        await client.SendMailAsync(message, cancellationToken);
    }
}
