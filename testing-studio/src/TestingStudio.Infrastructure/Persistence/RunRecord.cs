namespace TestingStudio.Infrastructure.Persistence;

public sealed class RunRecord
{
    public required string Id { get; init; }
    public DateTimeOffset StartedAtUtc { get; init; }
    public required string Status { get; init; }
}
