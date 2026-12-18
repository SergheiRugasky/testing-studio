using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using TestingStudio.Application;

namespace TestingStudio.Infrastructure.Persistence;

public sealed class RunPersistence(ArtifactStore artifacts, IServiceScopeFactory scopes)
{
    public async Task<string> PersistAsync(string runId, CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var database = scope.ServiceProvider.GetService<StudioDbContext>();
        if (database is null)
            return "PostgreSQL is not configured; run artifacts remain on disk.";

        var detail = await artifacts.ReadAsync(runId, cancellationToken);
        if (detail is null)
            return "No completed run summary to persist.";

        var record = FromSummary(detail);
        var existing = await database.Runs.FindAsync([record.Id], cancellationToken);
        if (existing is not null)
        {
            if (existing.Status != record.Status || existing.StartedAtUtc != record.StartedAtUtc)
                throw new InvalidOperationException("Run ID already has conflicting persisted metadata.");

            return "Run metadata already persisted: " + runId;
        }

        database.Runs.Add(record);
        await database.SaveChangesAsync(cancellationToken);
        return "Run metadata persisted to PostgreSQL: " + runId;
    }

    public static RunRecord FromSummary(RunDetail detail)
    {
        if (!CommandPolicy.IsRunId(detail.Id) ||
            !DateTimeOffset.TryParseExact(detail.Id, "yyyy-MM-dd'T'HH-mm-ss-fff'Z'",
                CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var started))
            throw new ArgumentException("Invalid run timestamp.");

        if (detail.Summary.ValueKind != JsonValueKind.Object ||
            !detail.Summary.TryGetProperty("status", out var value) ||
            value.ValueKind != JsonValueKind.String ||
            value.GetString() is not ("accepted" or "failed"))
            throw new JsonException("Run summary has no valid final status.");

        return new RunRecord { Id = detail.Id, StartedAtUtc = started, Status = value.GetString()! };
    }
}
