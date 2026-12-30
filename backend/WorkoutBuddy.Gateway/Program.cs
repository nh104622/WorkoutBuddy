using System.Net;
using Azure.Core;
using Azure.Identity;
using Yarp.ReverseProxy.Configuration;
using Yarp.ReverseProxy.Transforms;

var builder = WebApplication.CreateBuilder(args);
var origin = builder.Configuration["Gateway:Origin"];
var resource = builder.Configuration["Gateway:Resource"];
if (!Uri.TryCreate(origin, UriKind.Absolute, out var originUri)
    || !string.IsNullOrEmpty(originUri.UserInfo)
    || !string.IsNullOrEmpty(originUri.Query)
    || !string.IsNullOrEmpty(originUri.Fragment)
    || originUri.AbsolutePath != "/"
    || (originUri.Scheme != Uri.UriSchemeHttps
        && !(builder.Environment.IsDevelopment() && originUri.IsLoopback && originUri.Scheme == Uri.UriSchemeHttp)))
{
    throw new InvalidOperationException("Configure Gateway:Origin as an HTTPS origin.");
}
if (string.IsNullOrWhiteSpace(resource) || !Uri.TryCreate(resource, UriKind.Absolute, out _))
{
    throw new InvalidOperationException("Configure Gateway:Resource as the backend application's App ID URI.");
}

var credential = new ManagedIdentityCredential(new ManagedIdentityCredentialOptions());
var tokenRequest = new TokenRequestContext([$"{resource.TrimEnd('/')}/.default"]);
builder.Services.AddReverseProxy()
    .LoadFromMemory(
        [new RouteConfig { RouteId = "api", ClusterId = "api", Match = new RouteMatch { Path = "{**catch-all}" } }],
        [new ClusterConfig
        {
            ClusterId = "api",
            Destinations = new Dictionary<string, DestinationConfig>
            {
                ["origin"] = new() { Address = originUri.AbsoluteUri },
            },
        }])
    .AddTransforms(context =>
    {
        context.UseDefaultForwarders = false;
        context.AddRequestTransform(async transform =>
        {
            var request = transform.HttpContext.Request;
            var forwardedFor = request.Headers["X-Forwarded-For"].ToString().Split(',').LastOrDefault()?.Trim();
            if (!IPAddress.TryParse(forwardedFor, out var clientAddress)
                || request.Headers["X-Forwarded-Proto"].ToString() != "https")
            {
                transform.HttpContext.Response.StatusCode = StatusCodes.Status400BadRequest;
                return;
            }

            var headers = transform.ProxyRequest.Headers;
            headers.Remove("X-WorkoutBuddy-Gateway-Token");
            headers.Remove("X-WorkoutBuddy-Client-IP");
            headers.Remove("X-Forwarded-For");
            headers.Remove("X-Forwarded-Proto");
            headers.Remove("X-Forwarded-Host");
            headers.Remove("X-Forwarded-Prefix");
            headers.Remove("Forwarded");
            var token = await credential.GetTokenAsync(tokenRequest, transform.HttpContext.RequestAborted);
            headers.Add("X-WorkoutBuddy-Gateway-Token", token.Token);
            headers.Add("X-WorkoutBuddy-Client-IP", clientAddress.ToString());
        });
    });

var app = builder.Build();
app.MapGet("/healthz", () => Results.Ok());
app.MapReverseProxy();
app.Run();
