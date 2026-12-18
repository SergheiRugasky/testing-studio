using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using TestingStudio.Api;
using TestingStudio.Application;
using TestingStudio.Infrastructure;
using TestingStudio.Infrastructure.Persistence;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://127.0.0.1:5187");
var enginePath = builder.Configuration["TestingStudio:EnginePath"] ?? "../../../feniks-playground";
var engine = new EngineOptions(
    Path.GetFullPath(enginePath, builder.Environment.ContentRootPath),
    builder.Configuration.GetSection("TestingStudio:Models").Get<string[]>() ?? [],
    builder.Configuration.GetSection("TestingStudio:OutputRoots").Get<string[]>());
builder.Services.AddSingleton(engine);
builder.Services.AddSingleton<ArtifactStore>();
if (builder.Configuration.GetConnectionString("TestingStudio") is { Length: > 0 } connectionString)
{
    builder.Services.AddDbContext<StudioDbContext>(options => options.UseNpgsql(
        connectionString, postgres => postgres.MigrationsHistoryTable("__ef_migrations_history", "studio")));
}
builder.Services.AddSingleton<OutputDirectories>();
builder.Services.AddSingleton<RunPersistence>();
builder.Services.AddSignalR();
builder.Services.AddSingleton<IJobUpdates, HubJobUpdates>();
builder.Services.AddSingleton<JobRunner>();
builder.Services.AddHostedService<JobRunner>(serviceProvider => serviceProvider.GetRequiredService<JobRunner>());

var app = builder.Build();

// No CORS. This is a local development tool, not a remote execution service.
// Explicitly limit browser origins, including SignalR WebSocket handshakes.
var allowedOrigins = new HashSet<string>(StringComparer.Ordinal)
{
    "http://127.0.0.1:5187", "http://localhost:5187",
    "http://127.0.0.1:4200", "http://localhost:4200"
};
app.Use(async (context, next) =>
{
    var host = context.Request.Host.Host;
    if (host is not ("localhost" or "127.0.0.1") ||
        context.Connection.RemoteIpAddress is { } remote && !System.Net.IPAddress.IsLoopback(remote))
    {
        context.Response.StatusCode = 403;
        return;
    }
    var origin = context.Request.Headers.Origin.ToString();
    if (origin.Length > 0 && !allowedOrigins.Contains(origin))
    {
        context.Response.StatusCode = 403;
        return;
    }
    if (context.Request.Path.StartsWithSegments("/api") &&
        !HttpMethods.IsGet(context.Request.Method) &&
        context.Request.Headers["X-Testing-Studio"] != "local")
    {
        context.Response.StatusCode = 403;
        return;
    }
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    if (context.Request.Path.StartsWithSegments("/api"))
        context.Response.Headers.CacheControl = "no-store";
    await next();
});

var api = app.MapGroup("/api");
api.MapGet("/health", (ArtifactStore store) => Results.Ok(new { engineAvailable = store.EngineAvailable }));
api.MapGet("/config", (EngineOptions options, ArtifactStore store, OutputDirectories directories) =>
    Results.Ok(new { enginePath = options.Root, models = options.Models, engineAvailable = store.EngineAvailable,
        outputRoots = directories.Roots }));
api.MapPost("/output/validate", (OutputSelection selection, OutputDirectories directories) =>
{
    try
    {
        var result = directories.Validate(selection.Destination, selection.RunId);
        return Results.Ok(new { directory = result.Directory, output = result.Output });
    }
    catch (Exception ex) when (ex is ArgumentException or IOException or UnauthorizedAccessException)
    { return Results.BadRequest(new { message = "Destination unavailable: " + ex.Message }); }
});
api.MapGet("/runs", async (ArtifactStore store, CancellationToken token) =>
    Results.Ok(await store.ListAsync(token)));
api.MapGet("/runs/{id}", async (string id, ArtifactStore store, CancellationToken token) =>
{
    if (!CommandPolicy.IsRunId(id)) return Results.BadRequest(new { message = "Invalid run ID." });
    try
    {
        var detail = await store.ReadAsync(id, token);
        return detail is null ? Results.NotFound() : Results.Ok(detail);
    }
    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Text.Json.JsonException)
    {
        return Results.Conflict(new { message = "Run data is unavailable or incomplete." });
    }
});
api.MapGet("/runs/{id}/spec", async (string id, ArtifactStore store, CancellationToken token) =>
{
    if (!CommandPolicy.IsRunId(id)) return Results.BadRequest(new { message = "Invalid run ID." });
    try
    {
        var spec = await store.ReadSpecAsync(id, token);
        return spec is null ? Results.NotFound() : Results.Text(spec, "text/plain");
    }
    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
    {
        return Results.Conflict(new { message = "Export is unavailable." });
    }
});
api.MapGet("/runs/{id}/project", async (string id, ArtifactStore store, CancellationToken token) =>
{
    if (!CommandPolicy.IsRunId(id)) return Results.BadRequest(new { message = "Invalid run ID." });
    try
    {
        var files = await store.ReadProjectAsync(id, token);
        return files is null ? Results.NotFound(new { message = "Accepted project is unavailable." }) : Results.Ok(files);
    }
    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Text.Json.JsonException)
    {
        return Results.Conflict(new { message = "Validated project files are unavailable or incomplete." });
    }
});
api.MapGet("/jobs/current", (JobRunner jobs) => Results.Ok(jobs.Current));
api.MapPost("/jobs", async (CommandRequest command, JobRunner jobs, CancellationToken token) =>
{
    try { return Results.Accepted(value: await jobs.StartAsync(command, token)); }
    catch (ArgumentException ex) { return Results.BadRequest(new { message = ex.Message }); }
    catch (InvalidOperationException ex) { return Results.Conflict(new { message = ex.Message }); }
    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Text.Json.JsonException)
    { return Results.Conflict(new { message = "Run data is unavailable or incomplete." }); }
});
api.MapPost("/jobs/{id}/cancel", async (string id, JobRunner jobs) =>
    await jobs.CancelAsync(id) ? Results.Accepted() : Results.Conflict(new { message = "No cancellable job." }));
app.MapHub<StudioHub>("/hubs/jobs");

var ui = Path.GetFullPath("../testing-studio-ui/dist/testing-studio-ui/browser", builder.Environment.ContentRootPath);
if (Directory.Exists(ui))
{
    var provider = new PhysicalFileProvider(ui);
    app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = provider });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = provider });
}
else
{
    app.MapGet("/", () => Results.Text("Build the Angular application with npm run build, then restart the API."));
}
app.Run();

internal sealed record OutputSelection(string Destination, string RunId);
